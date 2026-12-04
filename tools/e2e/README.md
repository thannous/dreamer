# TesterArmy E2E

Default framework for new journeys since the owner's 2026-10-05 instruction.
All active E2E entry points use this runner since 2026-10-21; the duplicated
Playwright test runners are retired. The complete web campaign is
`mise exec -- npm run test:testerarmy:all`: four Dreamer locale/feature contexts
and their coverage union, Lucid, Meditation, the built site, all three apps' personas through
the saved ChatGPT Pro login and the owned local backend. It requires that login
and fails without actual model calls; no API-key fallback is configured. Use
`npm run test:testerarmy:login` only if a saved login is missing. Native runs retain
their separate identified Release/device requirements. See the
[complete campaign and focused commands](CAMPAIGN.md) and
migration record (Git history).

## Locked versions

Follow https://docs.expo.dev/guides/using-e2e/ and the skill bundled in this
package's `node_modules/e2e/skills/e2e/`. Dependencies and lockfile are isolated
from the application's Playwright version. The runner is `e2e` 0.26.0. The web adapter 0.17.1 and mobile adapter 0.13.0
use `@e2e-dev/core` 0.26.0, pinned beside the runner because both adapters ask for it
as a peer. The web adapter and the isolated
Playwright matcher both use 1.65.1. Mobile uses `agent-device` 0.21.44.
The PR selection filter uses `@e2e-dev/decision` 0.3.4. The model integration
uses `ai` 7.0.185 and `@ai-sdk/openai` 4.0.126. Node 26.13.1 is pinned at the
repository root.

The tool manifest owns the direct pins. The runner checks installed versions and
records them in each run’s evidence. Persona model calls must name the saved-login
provider `chatgpt.responses`. See the [SDK migration notes](SDK-NOTES.md) for the
fixture lifecycle and the journeys that use it.

## Workers and file order

Local web runs use several workers: half the CPU cores, at most eight, or
`E2E_WORKERS=<n>`. Files run in parallel against the one local server, each
attempt in its own browser context and storage; a file's tests stay in order.
One long file therefore sets a campaign's length, so long journeys are split into
files of a few minutes at most: the site's `tests/site*.web.e2e.ts` (shared code in
`site-fixtures.ts`), Dreamer's `dreamer-onboarding-features*.web.e2e.ts`, the
release-only `dreamer-release-*.web.e2e.ts` and Lucid's `lucid.*web.e2e.ts`.

The PR gate (`pr-gate.mjs`) goes further, for the mock web products only:

- `E2E_FULLY_PARALLEL=1` runs a file's journeys side by side, on separate
  workers. It holds because no gate journey keeps state in its file, a
  `beforeAll`/`afterAll` hook or a serial group (`journey-passes.test.mjs`
  refuses one that does).
- The gate overlaps its runs in two lanes, the English Dreamer pass beside the
  other passes, and gives them a shared worker budget from the machine's idle
  cores when it starts: from what one run had (half the cores, at most eight) to
  12, one per idle core (`gateBudget`, `gateLanes`). A journey costs about
  three quarters of a core; starved of CPU it fails on the app's timed sequences,
  so more workers than the machine has room for makes the gate red, not faster.
- Every run goes to its end: one gate run names every red journey.
- `E2E_JOURNEY_REUSE=1` (parcours only, inside `verify:pr`'s isolated copy) leaves
  out a journey that already passed on the same inputs: every tracked file except
  documents, `tools/dev-local/` and the other journey files, plus its product,
  language and feature-sheet context (`journey-passes.mjs`). The passes are kept in
  `<git-common-dir>/verify-cache/e2e-journey-passes/` for fourteen days, and only
  for journeys the qualification accepted (`verifyReport`, or `verifiedPasses` for
  the green journeys of a red run). A run by hand, `verify:release` and the smoke
  run reuse and record nothing.
The backend's `backend-*.web.e2e.ts` files run side by side as well: each test
creates its own accounts on the run's own stack, AI admission limits count per
account (the shared backlog cap of 200 is far above the few jobs the files queue)
and its helper servers take free ports. The branch target keeps one worker, since its journeys
share persistent test accounts.
The backend product's stack is the `backend` service (`backend-service.ts`): e2e
starts it before Expo and destroys it after the run, so `run`, `explore` and `mcp`
need only `node tools/e2e/run.mjs backend web <command>`. `E2E_BACKEND_MAIL=1` adds
Mailpit and `E2E_BACKEND_QUALIFY_TI528=1` runs TI528 on the same stack once every
journey has passed; `test:e2e:backend` sets both from `--mail` and `--qualify-ti528`.
Tests read the stack through the `backend` fixture. A detached guard
(`backend-stack-guard.mjs`) destroys the stack and its private workdir even if the
runner is killed; no stack starts before it listens, and if it dies the service
destroys the stack itself.
A native target drives one device, so Dreamer's `dreamer.*mobile.e2e.ts` files are
split by the Release profile their journeys need, for reading rather than for speed.
With `CI` set the runner keeps one worker; no hosted CI launches these campaigns,
and `--shard` stays a local selection that `collect` unions. Native runs keep one
worker per named device. e2e starts the slowest files first from
`<output>/timings.json`, a history it smooths over recent runs. Each run gets a new
output directory, so the runner keeps that file, and the report of the last run with
no `--grep`, `--tag`, `--shard` or run budget, in
`$(git rev-parse --git-common-dir)/verify-cache/e2e-durations/` and seeds the timings
into the next output directory (the kept report is what `timings.mjs` reads; it is
never seeded back). A blocked run, or one where no test passed, leaves both as
they were. Without that file, files start in collection order.

## SDK version notes

What each SDK version changed for this harness is in [SDK-NOTES.md](SDK-NOTES.md), newest
first. Add a section there with each upgrade.

## Upgrading the SDK

These pins describe the current package, not a permanent version ceiling. Within
requested work, read the candidate version's installed skill/topics and peer ranges,
update only this isolated package/lockfile, then pilot collection/loader, one relevant
real journey and its report/cleanup. A compatible candidate may be adopted after
its applicable checks pass without another generic permission request. Keep exact
pins and existing provider budgets; an upgrade does not enable a provider or Jev.
An AI SDK or decision bump updates `SDK_PINS` in the same change.

## Dreamer reminder settings diagnostic

Run the diagnostic from the repository root. Core opens a fresh mock guest,
goes to Settings → Rituals, captures the section and reads both the dream
reminder and weekly recap switches. It starts its own loopback Metro server on
web and applies the same browser network guard as the test runner.

```sh
mise exec -- npm --prefix tools/e2e run diagnostic:settings -- web
E2E_RELEASE_RECEIPT=ANDROID_RELEASE_JSON mise exec -- npm --prefix tools/e2e run diagnostic:settings -- android
E2E_RELEASE_RECEIPT=IOS_RELEASE_JSON mise exec -- npm --prefix tools/e2e run diagnostic:settings -- ios
```

The native command uses the identified Dreamer `mock-persistent` Release on an
owned virtual device, with the same device lock and binary checks as native
journeys. The automatic Simlock path leases a virtual device and installs the
build. An explicit `E2E_DEVICE` uses the caller's dedicated target; start with
fresh guest app data. The diagnostic only completes first-launch onboarding.

Choose at most one mode after the platform. No flag uses deterministic
navigation and reads. `--agent` uses the saved ChatGPT QA login to open full
settings and records the confirmed navigation. Core then reveals Rituals and
reads the switches. `--replay-only` requires a confirmed path for
the same platform and UI language and blocks all model calls. `--extract` keeps
deterministic navigation and uses the same QA login to read the two booleans,
then checks them against the controls in that session.

`tools/e2e/.e2e/diagnostic-settings/<platform>/<run>/diagnostic.json` records the
capture path, values, runtime, versions, navigation time and model calls, and
resource closure. On native, `end.json` also records the installed app and
device cleanup outcome. The Core cache and diagnostic artifacts are local.
Run the qualifying journeys for a PR or Release through the TesterArmy runner.

## Checking a journey's stability

Runs keep `retries: 0`, so nothing reports a journey that passes most of the time.
To look for one, repeat the journeys a few times; each repetition is its own result:

```sh
mise exec -- node tools/e2e/run.mjs dreamer web run --tag smoke --exclude-tag bugbash --repeat-each 3
```

The seven Dreamer smoke journeys repeated three times take about 50 s. A file, a
`--grep` or another product narrows or moves the check. It is run on demand, after
touching a journey or when one fails without a cause; it is not part of `verify:pr`.

## Where a run spends its time

`timings.mjs` reads a finished run's `report.json` and answers where its time went:
wall and summed test time, the slowest files, tests and steps (with their source
line), time per step API, the slow steps that repeat (the same API and label over
`--slow`, 3 s by default) and the artifacts' size by kind. It takes a report, a run
directory, or a product-platform for the kept last full run:

```sh
mise exec -- node tools/e2e/timings.mjs dreamer-web
mise exec -- node tools/e2e/timings.mjs tools/e2e/.e2e/lucid-web/<before> lucid-web
```

A second report sets the two runs side by side (wall time, summed test time, time per
API, artifact size), to measure a change before proposing it. `--top <n>` bounds each
list (10) and `--json` prints the same figures for a script.

## Test ID guard

`test-ids.test.mjs`, run with the zone tests whenever app code changes, fails when a
journey asks for a literal test ID the app no longer writes, directly or through a
fixture helper. It reads text: every string literal in the app counts as written, IDs
unpacked from an array in a loop and helpers called as methods are not followed.

## Authoring a journey

New journeys are written from this directory with
`E2E_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1 mise exec -- npx e2e run --watch`
(e2e 0.25.0). Watch reruns when a test, a neighbouring source file, or the
config is saved. It is for authoring. Qualifying runs stay on `run.mjs`.
`run.mjs`, `full-campaign.mjs`, the bug bash, the iPhone sandbox runner and
`npm run test:testerarmy:login` set both variables themselves; a direct `npx e2e`
needs them. A saved `e2e telemetry disable` stops usage events, but not the daily
registry update check or `e2e feedback`: only the environment variables stop those.
`run.mjs` starts its SDK `list` and `run` children with `CI=1` and `NO_COLOR=1`,
so a `test.only` left from authoring fails with `ONLY_IN_CI` instead of
narrowing the run to that test: `list` exits 2, a run stops with exit 3 before
the engine starts. Remove `.only` before a qualifying run. Its web worker count
still follows the caller's own `CI`, and the guarded `mcp` entry stays out of CI mode.

Before tagging a web mock journey `smoke` or `zone-*`, repeat it in the gate's
context, from the repository root:

```sh
E2E_PERSONAS=0 E2E_BUGBASH=0 E2E_WEB_LOCALE=en-US EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED=false \
  mise exec -- node tools/e2e/run.mjs dreamer web run --grep 'TITLE' --repeat-each 5
```

Replace `dreamer` with `meditation`, or with `lucid` and `E2E_WEB_LOCALE=fr-FR`.
A Dreamer zone journey runs in each `DREAMER_CAMPAIGN_CONTEXTS` entry
(`verify-local.config.mjs`) that selects it: repeat it with that locale and
feature-sheet value, since a locale-tagged journey run in another context is
skipped, not repeated. Retries and the cache are off, so each
repeat is independent. This is not for personas, agent steps (model calls) or
backend journeys.

From the repository root:

```sh
mise exec -- npm run test:testerarmy:setup
mise exec -- npm run test:testerarmy:browsers
mise exec -- npm run test:testerarmy
mise exec -- npm run test:testerarmy:lucid
mise exec -- npm run test:testerarmy:meditation
mise exec -- npm run docs:build
mise exec -- npm run test:testerarmy:site
mise exec -- npm run test:testerarmy:typecheck
```

`test:testerarmy:browsers` installs the engine's exact Chromium version and
keeps the full browser for local `--headed` runs. For headless-only hosts, use
`npm run test:testerarmy:browsers -- --only-shell`; a fresh Linux host adds `--with-deps`.
The headless shell is the same executable the unchanged engine already launches.
The PR readiness probe launches that shell, checks its reported browser version
against the engine's manifest, and closes it. A missing or mismatched engine,
browser, or failed cleanup keeps the gate unavailable.
The portable Node installer resolves Playwright from `@e2e-dev/web`, verifies
matcher version parity and preserves other projects' installed browsers.
It does not reuse the root application's different Playwright installation.

App commands run the existing package scripts through pinned Node's `--run`,
including on Windows, where directly spawning `npm` cannot execute `npm.cmd`.
Matcher preloads use file URLs and the inherited PATH keeps its original casing.
Common guard tests simulate link metadata over real files on every OS; they need
no Windows symlink privilege and keep the same cases and assertions.

Discovery starts no engine: `mise exec -- node tools/e2e/run.mjs lucid web list`.
To use an already open local Chrome instead of downloading or launching a test
browser, enable its remote debugging and set `E2E_WEB_CDP_ENDPOINT` to its
loopback DevTools HTTP or WebSocket URL before running the same commands.
The engine creates its own test context, preserves existing tabs and sessions,
and disconnects without closing Chrome. An invalid or unreachable endpoint
fails the run; it does not fall back to launching another browser.
Each web run starts its own local server on a free port: the config declares
`http://127.0.0.1:0`, e2e picks the port when the config loads, hands it to the
command as `{port}` and reports the served origin as `baseOrigin`, so worktrees and
parallel runs no longer collide (`web-ports.mjs`). The backend (8085) and branch
(8087) targets keep their fixed port, which their CORS answer and saved sessions
name. `E2E_WEB_PORT` pins a port. Root app
services are mocked and external requests are blocked in app tests. Meditation
web proves routing/storage on the web only, not native audio or purchases.
Dreamer and Lucid retain Metro transforms by default and set both variant markers
explicitly. `E2E_KEEP_METRO_CACHE=0` requests a cold diagnostic; `1` explicitly
retains the cache. Other values fail. The Metro fingerprint isolates public,
native/router and effective RevenueCat resolver inputs. SDK replay remains off:
every selected journey and assertion still executes. Meditation keeps its cold
start until it has equivalent profile fingerprinting.
All Expo products probe Metro's `/status` endpoint during startup so repeated
short health requests do not restart static route compilation. Each journey
still opens the app and checks its actual UI and state.
Meditation web has a 180-second test and lifecycle budget: the public `app.open()`
and `app.restart()` methods use `config.timeout`, capped by the remaining test
budget. A per-test timeout alone does not raise that lifecycle limit. Other
products and native targets keep 120 seconds; action/assertion limits and retries
remain unchanged.
The app shows the onboarding story unless
`EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED=false`. The config forwards an
explicit value to the app command: `true` only when the run sets it, as in
`EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED=true mise exec -- node tools/e2e/run.mjs dreamer web run --trace`.
Without it, the story test is explicitly skipped and does not constitute
qualification of the shipped onboarding.
Dreamer also verifies that Quick Settings actually selects French and both
themes while preserving the Capture draft and language after reload. This
guards the web click regression from using a native gesture pressable there.
The journey opens the real Settings control, checks that preferences are
actionable, and requires closed drawers to expose no accessible radio controls.
It exercises the panel at 390 and 1280 pixels.

## Feature personas (opt-in pilot)

Dreamer's personas describe different needs, not only languages. Their English
goals run against the French UI on web, iOS Simulator and Android emulator,
using the existing synthetic mock accounts:

| Persona | Account fixture | Goal and exact outcome |
| --- | --- | --- |
| Camille, just awake | New | Keep notes for later; reopen the one entry and recover the exact editable story without a reading or paywall. |
| Alex, regular journaler | Existing free | Find a cloud-garden dream, add it to favourites, reopen it through that filter with its story intact. The fixture starts unfavourited. |
| Samira, reflecting | Plus | Check the dream's title in the conversation, send one exact question, receive a simulated reply, then find the same dream, question and reply on revisit. |
| Inès, guest without an account | Guest (no profile) | At the 10 offered chat exchanges, and with the 2 lifetime guest analyses spent, the page leads to the account form; Plus never promises the analyses back. From the empty journal, start a remembered dream. Web seeds consent/quota; native consumes the allowance through UI. |
| Lucas, exhausted free quota | Existing free | Keep a dream, inspect the Plus offer, decline it and retain the story; verify free allowance and zero mock purchase/restore calls. |

Definitions live in [dreamer-personas.ts](dreamer-personas.ts); journeys in
[web journeys](tests/dreamer-personas.web.e2e.ts) and
[native journeys](tests/dreamer-personas.mobile.e2e.ts). Deterministic
setup chooses the account through the mock UI. Each `agent.act()` discovers one
functional outcome through visible controls, immediately followed by exact
assertions. Model-reported success alone never passes a test. Exact text entry,
setup and persistence checks use SDK locators without model calls.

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

Persona actions and judgments default to `gpt-6.2-sol` in
`tools/e2e/persona-models.mjs`. The guarded runner records the model, provider
and call count for each action and judgment. `E2E_PERSONA_MODEL` or
`E2E_PERSONA_ACT_MODEL` overrides the actor. `E2E_PERSONA_JUDGE_MODEL` overrides
the judge. Each goal allows at most 16 actions, 12 model calls
and 32,000 input tokens per request. Each test has a 240-second timeout; retries
and replay stay off. Use one worker. The suite registers 11 web tests in French
and 7 native tests (the two native allowance journeys allow 360 seconds for exact setup).
Four web additions tagged `persona-pilot` also run in English and German:
first launch, recovery after a storage failure, symbol/collection discovery and
resuming a guide. Exact assertions check persistence, no duplicate save, unchanged
quota and the saved reading position. Each distinct goal has its own `agent.act`.
It is not a human usability study or a performance/framerate measurement.

Without `E2E_PERSONAS=1`, no persona test is registered and ordinary regressions
retain their zero-model-call contract. Personas accept only Dreamer, Lucid and Meditation, and refuse multiple
workers. Web isolates each browser context and blocks traffic
outside the local origin. Native setup selects French through visible settings;
`run.mjs` requires an identified `mock-persistent` Release on an owned virtual
device before setup may clear its synthetic data. Never point the campaign at a
personal account or real dream journal.

The canonical runner retains each test's trace, screenshot, exact source and
input identity, model usage, persona name and rerun environment in its unique
`.e2e/dreamer-{web,ios,android}/` directory. Qualification accepts model calls only for this
explicit campaign, checks the declared persona, actual act and judge model calls, and retains
both model overrides in the rerun environment, plus all existing assertion,
artifact and cleanup checks. A missing login or an
unexecuted journey is not a pass. Qualify a persona campaign with its `run`;
`collect` is reserved for the historical four-locale regression campaign and
does not aggregate persona runs. RTL, real service behaviour, physical-device
performance and Store behaviour remain outside this campaign. See the [SDK's subscription guide](https://e2e.tester.army/docs/subscriptions)
for access options. No Claude route is configured. The installed 0.25.0 docs
(`node_modules/e2e/docs/subscriptions.mdx`, "Use your coding agent") describe running agent steps on a Claude Code
or Codex login through the separate `@e2e-dev/acp` package. It is not installed
or pinned here: using it would add a dependency and an exact pin, and a new model
route that needs owner authorization, since its provider would see private
project content.

### Lucid and Meditation personas

[companion-personas.ts](companion-personas.ts) defines two needs per app: Lucid's
beginner and journal reader, Meditation's listener and breather. The same goals
run on web, iOS and Android with exact assertions after each agent action. The
closed [product contract](persona-contract.mjs) binds agent names and native
profiles; a different product's report or Release cannot qualify a run.

```sh
E2E_PERSONAS=1 E2E_WORKERS=1 mise exec -- node tools/e2e/run.mjs lucid web run --tag personas
E2E_PERSONAS=1 E2E_WORKERS=1 mise exec -- node tools/e2e/run.mjs meditation web run --tag personas
# Native: one worker is enforced. Use the product's identified Release receipt.
E2E_PERSONAS=1 E2E_SIMLOCK_PHYSICAL=never E2E_RELEASE_RECEIPT=path/to/release.json \
  mise exec -- node tools/e2e/run.mjs lucid ios run --tag personas
```

Use `lucid-mock` for Lucid and `meditation-local` for Meditation; replace the app
and platform for the other native combinations. Meditation's native profile uses
real bundled audio. Model/provider/version, budgets, source, installed Release,
cleanup and artifacts use the same qualification checks as Dreamer. These journeys
prove local behavior; they do not qualify production services or Store purchases.
If running web apps concurrently, give Meditation its own temporary `TMPDIR`:
its cold Metro cache purge must not race another active Metro cache.

### Dreamer native personas with Sol

[companion-personas.ts](companion-personas.ts) defines two needs per app: Lucid's
beginner and journal reader, Meditation's listener and breather. The same goals
run on web, iOS and Android with exact assertions after each agent action. The
closed [product contract](persona-contract.mjs) binds agent names and native
profiles; a different product's report or Release cannot qualify a run.

```sh
E2E_PERSONAS=1 E2E_WORKERS=1 mise exec -- node tools/e2e/run.mjs lucid web run --tag personas
E2E_PERSONAS=1 E2E_WORKERS=1 mise exec -- node tools/e2e/run.mjs meditation web run --tag personas
# Native: one worker is enforced. Use the product's identified Release receipt.
E2E_PERSONAS=1 E2E_SIMLOCK_PHYSICAL=never E2E_RELEASE_RECEIPT=path/to/release.json \
  mise exec -- node tools/e2e/run.mjs lucid ios run --tag personas
```

Use `lucid-mock` for Lucid and `meditation-local` for Meditation; replace the app
and platform for the other native combinations. Meditation's native profile uses
real bundled audio. Model/provider/version, budgets, source, installed Release,
cleanup and artifacts use the same qualification checks as Dreamer. These journeys
prove local behavior; they do not qualify production services or Store purchases.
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

Once the pilot passes, replace `persona-morning` with `personas` to run all seven tests
on the chosen platform. Do not set `E2E_WORKERS` for native: each invocation owns one
leased or explicitly named owned device and its lock. The first recorded action is `app.open()`, followed
by a fresh synthetic app state. Native assertions use accessibility locators,
keyboard dismissal, scroll-to-visible and the native AI consent dialog. Samira
checks the completed reply and edits an unsent draft after reopening; Lucas checks
zero purchase and restore calls. The runner retains installed binary identity
before/after the campaign and SDK cleanup diagnostics.

## Historical Dreamer UI parity

The 83 historical browser cases across 16 families run through TesterArmy with
their exact UI assertions, including mock billing, capture/edit/chat, continuous
reading, reflection, symbol dictionary, Explorer, settings persistence, Home,
Trends, responsive navigation, Journal geometry and feature-sheet stories.
No Playwright Test suite remains: it was deleted on 2026-10-21 (#529). Since the
owner decision of 2026-10-08 these 83 cases run only here: every former Playwright
title has a TesterArmy counterpart, with a stricter quota assertion and one
Europe/Paris browser timezone. Backend suites remain required. The relevant
functional assertions protect the current contract.
An obsolete expectation may be revised with a recorded product reason and a
focused current journey. Preserve the old red/pass result as history; it does not
automatically block feature or framework adoption or permit silently bypassing
verify:pr or verify:release.

New web bodies use the SDK surface, as the journeys on `traced-parity-test.ts`
do (`browser.route`, SDK locators and `expect`, `locator.boundingBox()`), so
trace.md numbers each tap and expect with its file:line; `browser.keyboard` and
`browser.mouse` replace `page.keyboard` and `page.mouse`. The smoke files
(`dreamer-journeys`, `dreamer-forgot-password`, `dreamer-journal-filters`,
`dreamer-billing`) and `dreamer-locale-de` register through `journeyTest()`: before
the first `app.open()` it sets the viewport, reduced motion when asked and the AI
consent, then opens `/`, so a body starts on onboarding. Their shared steps
(`startGuest`, `openSettings`, `selectProfile`, `journal`, `openDream`…) live in
`web-journeys.ts`. A password field's attributes are withheld, so its masking is
read with a `browser.locator` count; the forgot-password cooldown moves
`Date.now()` because e2e has no clock yet. `surfaceOf()` stays only for what e2e 0.24.0 and
web 0.16.1 lacked, for example `page.clock`, `toBeInViewport`, `toHaveCSS`,
`toBeEditable`, `context.setOffline`, per-test `grantPermissions`,
page events (`page.on`), `addStyleTag` (or `browser.evaluate`), second
contexts/pages and the branch target's `routeWebSocket`. Raw-page steps are not recorded, redacted or masked in
trace.md. e2e 0.25.0 and web 0.17.0 add `toBeInViewport`, `toBeEditable` and
`browser.setNetwork('offline')`; the bodies that reach them through `surfaceOf()` move
only with a replacement journey that passes.
Existing parity bodies keep their coverage until a replacement passes.
TesterArmy owns isolated attempts and traces; the pinned isolated Playwright
1.65.1 package supplies matchers only. The parity fixture preserves
Desktop Chrome 1280x720 by default (explicit mobile overrides remain), with
30-second actions and 15-second exact assertions from the historical config.
Attempts allow 180 seconds because a fresh Linux locale campaign used 57 seconds
compiling its first client bundle before the first body; assertions and zero
retries remain unchanged. Stable journeys
retain their 390x844 viewport. Service workers and external real services remain
blocked, and each case starts with `app.open()`.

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

verify:release's `testerarmy-dreamer` check runs the same four passes and retains
every timestamped report, screenshot, trace, source/input hashes and
browser-context artifact. Lucid, Meditation and site commands keep their existing behavior;
locale flags apply only to web. The port is free unless `E2E_WEB_PORT` pins one.
The matcher preload applies only to the CLI/workers. Expo receives the caller's
original `NODE_OPTIONS` value or absence; native and inspection commands receive
no preload. No model or replay is needed for these bodies.

Two historical selectors changed with responsive navigation: Today exposes a
back button on desktop and a tab on mobile, while Journal uses its visible
navigation ID. The reading-content assertion now requires substantive text
across words instead of requiring one twenty-character word, which the mock
French copy never contains. Remaining transcript, questions, symbols, state,
geometry and action assertions are retained. This is UI/mock qualification;
it does not prove backend interpretation, durability, purchases or native text.
The original Playwright tests were removed on 2026-10-21 (#529) after the full
TesterArmy migration.

## Continuous integration and SDK checks

All validation runs locally through `verify:pr` and `verify:release` on Windows
and Linux, with the same common cases and assertions. The PR gate
(`tools/e2e/pr-gate.mjs`: `parcours-touches` and `smoke-journeys`) starts a browser
only for an app diff, a changed web journey or one of its shared steps, or a
change to the stack every journey runs on (`SMOKE_STACK` in `zones.mjs`:
dependencies, build config, the mock web app, the e2e runner and its web helpers).
Documents, unit tests and snapshots under the app folders, and an edit to a
release-only file listed in `UNZONED` start nothing. On a published master the
diff is empty, so a release run launches nothing. The site campaign
(`testerarmy-site`) runs only in `npm run verify:release:site`, on the `docs/`
that its `site` check built. CircleCI runs only an
optional installation benchmark (manual/API trigger plus `run_e2e_benchmark=true`);
see the [CircleCI guide](../../doc_web_interne/docs/circleci-migration.md).
`npm run test:testerarmy:benchmark` reproduces it locally without root dependencies:
three isolated locked npm installs, each followed by full Chromium and headless
shell downloads into separate empty directories, in alternating order.
`-- --runs 1` is a quick pilot. Reports and logs are under
`.tmp/e2e-benchmark/results/`; disposable packages/browsers stay outside that
artifact directory. No system packages, app, suite, model, native build or device
are launched. Timings do not qualify application behavior.
Local journeys retain their existing reports, screenshots, trace pages and source
identity under `tools/e2e/.e2e/`. `E2E_KEEP_METRO_CACHE=1` drops Metro's `--clear`
for Dreamer and Lucid when explicitly requested; fingerprint isolation remains.

`npm run dependencies:check` validates the installed Expo SDK's expected native
dependencies before the app quality checks. Dreamer and Lucid share the root
manifest. Meditation has its own manifest and check:
`npm --prefix apps/meditation run dependencies:check`.
Run the affected check before a local native build; verify:release checks both
manifests (`release-contracts` and `meditation`).

## Dreamer native recovery journeys

`npm run release:simulators` chains the native build and run commands below for one candidate
commit in a managed workspace and writes one report: the `mock-persistent` profile on the iOS
Simulator and the Android emulator by default, plus `production-apk` and `local-backend` with
`--suites all`. One platform's runs go on while the other platform builds; see
[simulator tests](../../doc_web_interne/docs/tests-simulateurs.md).

The [native journey runbook](native-journeys.md) covers real local Auth/storage,
offline sync, account isolation, analysis/chat recovery and system recognition
from a QA audio file. It gives identified iOS/Android build and run commands,
shared-backend locking, owned-app termination between platforms, and the explicit
limit: file recognition does not qualify physical microphone capture. The
campaign evidence (Git history)
identifies fresh runs and justified reuse separately: composite coverage is not a
fresh 6/6 campaign, and excluded iOS speech remains unqualified. The runbook's
section « Écrire une étape native » applies to every native journey: a control that
just arrived is tapped once it holds still (`tapWhenStill`), device state is restored
in `afterEach`, and it says what each platform's reset clears.

## Android release evidence

Since the owner decision of 2026-10-14, Maestro is retired and this runner holds
the Android release journeys. `npm run android:gates:strict` passes its
TesterArmy check only when a run under `tools/e2e/.e2e/dreamer-android/` has a
final `end.json` with `applicationQualified: true` and exit 0, for the installed
`production-apk` build of `com.tanuki75.noctalia` whose versionCode is the
candidate's (`QA_ANDROID_VERSION_CODE`, else `app.json`). The run must also be on
the commit under qualification, from a clean working tree whose source stayed
stable, without `--grep`, `--tag`, `--exclude-tag`, `--tag-mode` or `--shard`; its
build receipt must name that same commit as its source; its folder must be
complete and pass `verifyEvidenceFiles`; its `source-start.json` and
`source-end.json` must both name that commit, record an empty working tree and
hold equal file maps (`compareSnapshots`), whatever `end.json` says, since
`end.json` is outside the run manifest; and the APK it tested and installed must
have the sha256 of the candidate APK named by `QA_ANDROID_RELEASE_APK`. Build that profile with
the native build command below (`E2E_BUILD_PROFILE=production-apk`), then run
`E2E_DEVICE=<emulator-serial> E2E_RELEASE_RECEIPT=<its release.json> npm run test:testerarmy:mobile -- dreamer android run --install-release`.
Its journeys stay offline; they do not prove purchases, real voice or backend
accounts. Real voice and RevenueCat Test Store purchases follow the manual
checklists (the voice one is an optional manual test that does not block
`android:gates:strict`, owner decision 2026-10-17) of `doc_web_interne/docs/android-expo57-qa-runbook.md` and
`doc_web_interne/docs/revenuecat-qa-workflow.md`.

## Native Release provenance and diagnostic handoff

Current delivered native evidence and retained limits: retrospective qualification (Git history). Historical reports retain their original source/build identities.

Requested native implementation/QA includes necessary local generation in its
isolated worktree after SDK/profile checks; reuse compatible existing native
projects first and prefer explicit `prebuild --no-install` when generation is needed.
Do not regenerate another task's project or ask for this same scope
again. Data ownership, signing, providers/budgets, EAS/Store and publication remain
separate boundaries. The build runner below still requires an existing native project.
`run.mjs <product> <platform> build` runs the installed Expo SDK dependency check
and an explicit Release command descriptor, then writes an immutable `release.json`.
It never generates a native project or selects a phone. The descriptor accepts
`gradlew :app:assembleRelease`, the existing Android Release script with
`--reuse-native-project`, or `xcodebuild -configuration Release ... build`.
Android requires Java 17, an installed SDK and an OTA-disabled embedded bundle.
iOS requires an existing project/Pods, an embedded JS bundle and a Simulator build.

### Automatic Simlock reservation

For a native `run` without `E2E_DEVICE`, the runner reserves one disposable
simulator or emulator from the configured Simlock pool, installs the Release
identified by `E2E_RELEASE_RECEIPT`, runs the selected journeys and releases its
own lease after the SDK and device checks finish. It waits for capacity by default
and never downloads a runtime. On Android it first asks, without waiting, for a free
phone enrolled in the Simlock fleet (owner decision 2026-11-06), and falls back to the
emulator pool when none is free: `E2E_SIMLOCK_PHYSICAL=auto` (default), `only` (wait
for a phone) or `never`. A phone serial is accepted only from such a lease, never from
`E2E_DEVICE`; its evidence says `physical: true`. A pinned `E2E_SIMLOCK_MODEL` or
`E2E_SIMLOCK_OS` asks for an emulator. Before using a phone the runner checks, over the
default adb server, that it answers over USB and does not already hold the run's app:
a run would replace that app and clear its data, and Simlock's release, which only
uninstalls apps installed after the phone was enrolled (`simlock device add`), would
leave the test build in place. Such a phone is returned and an emulator taken instead.
The local Simlock worker sends `adb --lease` to its private emulator server, which
does not see USB, so the shim drives a leased phone through the default server
(port 5037), after the same lease checks, and refuses the commands Simlock's own phone
handler refuses plus `emu`. Journeys that change a device-wide setting (airplane mode,
appearance, orientation) skip on a phone, since its release restores none of them.
iOS uses Simulators only. A missing or malformed
receipt is refused before reserving; a lost lease or unconfirmed release fails
the run. `simlock-lease.json` and `simlock-release.json` in the run directory
record the reservation and its acknowledged release; the existing `end.json`
remains the final verdict.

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
Android requires Simlock to return the port of its private ADB server; the runner
refuses a grant without it instead of using the shared default server. That
server is private to Simlock, not to one lease: every Simlock emulator is on it,
and a released one may stay attached for the next lease, so device commands
must go through the shim. agent-device takes `adb` from `ANDROID_SDK_ROOT` or
`ANDROID_HOME` before `PATH`, so the runner points both at a per-run SDK root whose
only `adb` is the shim; the shim restores the real SDK for Simlock itself.
The foreground lease holder renews while the runner lives and is bound to its PID.
It runs in its own process group, so Ctrl-C reaches only the runner, which stops at
its next checkpoint, cleans up and then releases. Simlock 0.4.0 keeps a request
queued for capacity after its client dies and grants it anyway, so an interrupt
while queued waits until the request is granted (then released at once) or times
out. Never kill a queued holder: its later grant would block the pool until the
30-minute lease TTL expires.
On a local Simlock worker the shims' `--lease` scoping is advisory: once the lease
is lost or released they refuse every further device command, and after a loss
no SDK child starts. Each shim call also checks that this runner's lease holder is
still alive, so a loss during a synchronous install or collection is refused at once.
Codex and Claude use their existing Simlock session identity; a plain terminal
gets an invocation-specific identity shared by the lease and release commands.
Before reserving on the Mac mini, follow
`~/Projects/infra-ops/storage-guard/AGENT_RULES.md`: scan, register the campaign
with an honest device/build budget, and finish it afterward. The runner does not
register that storage campaign automatically.

An explicit `E2E_DEVICE` keeps the existing owned-device flow and does not acquire
a Simlock lease. `list`, `build`, `inspect` and `mcp` do not auto-reserve devices.
A run resolves an iOS Simulator name to its UDID, and refuses a name that two available
Simulators share. The SDK, the device lock and the rerun environment then use that UDID
(or the emulator serial). The device gets its own agent-device session,
`noctalia-<platform>-<12 hex of the id's sha256>`. The default `e2e-<target>-0` is the
same for every device on the shared daemon, where two runs would interleave their taps.
`evidence.json` records the device's id, name, OS version and model as `deviceIdentity`.
The Simlock lease and the existing runner lock serve different purposes; neither
replaces the Release receipt, installed identity checks or native evidence.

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

Set `JAVA_HOME` to the installed Java 17 runtime as required by the existing local
Android build guide. Resolve `BUILD_RUN` to the exact newly printed receipt;
there is no latest-run fallback. The receipt contains build command/exit, source
and native-input hashes, actual version/bundle, APK SHA or complete `.app` hashes,
profile flags, OTA identity and signing state. The identified APK or `.app` is copied into that immutable
build output and its hash rechecked before the receipt is written, so rebuilding
the native cache does not invalidate an earlier rerun. Partial copies never
produce a successful receipt. Local package and CocoaPods links
are hashed with their in-checkout destinations; foreign links/cycles are refused.
Metro's public `cacheVersion` retains its upstream seed and includes a hash of
all `EXPO_PUBLIC_*` inputs plus the native/router profile selectors and effective
RevenueCat web-stub setting. Release
exports in CI can disable automatic cache resets; profiles must have separate
transform keys even when their source files are identical. Inputs are sorted
without locale rules, and values are never printed. See the official
[Metro configuration](https://metrobundler.dev/docs/configuration/#cacheversion).

New source inputs require a new build. Unchanged app/native input digests permit
reuse after a test-only commit; build-source and test-source revisions stay distinct.

With an explicit `E2E_DEVICE`, `--install-release` is opt-in and
simulator/emulator-only; a fresh Simlock lease installs the identified Release
automatically. The existing runner
holds the device lock, validates the receipt/source/binary, installs that binary,
pulls and hashes the installed APK (or hashes the installed Simulator `.app`),
then launches collection and SDK tests. The owner decision of2026-10-06 makes
installation/hash failures independent diagnostics: SDK continues on the owned QA
target, but a failed identity check cannot yield application qualification. An
invalid/missing build receipt, incompatible profile or foreign device still refuses
before launch. Without the install switch, the installed hash is still diagnosed.
The installed identity is checked again after the SDK returns. No EAS, Store,
physical install, unsigned storage fallback or model is enabled.

Profiles are `production-apk` (Dreamer real-service build; journeys stay offline),
`mock-persistent` (Dreamer synthetic account/data), `lucid-mock`, and
`meditation-local` (bundled content/audio). Load `.env.mock` or `.env.lucid.mock`
through `E2E_BUILD_ENV_FILE`, which uses the existing profile loader and disables
implicit dotenv mixing. Pass persistence/audio/feature flags explicitly. Lucid
Simulator persistence journeys require the existing entitlements and ad hoc local
signing (`CODE_SIGNING_ALLOWED=YES`, `CODE_SIGN_IDENTITY=-`); retain the signature
verification in the receipt. This is not a Store candidate.

The two Journal concurrency journeys require `mock-persistent` plus compile-time
`EXPO_PUBLIC_MOCK_CATEGORIZATION_DELAY_MS=30000` (allowed range 20000–60000).
The delay activates only in persistent mock mode. The real pending indicator
must be visible before editing and remain pending after the exact draft is entered;
its completion then precedes the unchanged-draft assertion and Journal round-trip.
No fixed test sleep or synthetic UI action is used. Other profiles explicitly skip
these cases; skips are not passes. See [the native coverage matrix](NATIVE-MATRIX.md).

Dreamer exact web coverage also exercises guest save/inline mock analysis,
authenticated save/rename/Journal round-trip, empty-search recovery, transcript
editing, cancelled and confirmed targeted deletion, favorite removal without
story loss, exhausted-quota refusal without story loss, exact fixture allowance
(Free `3 / 3`, the five-analysis fixture capped at its limit; Plus unlimited), and account Journal isolation after sign-out.
These are real browser UI journeys with the historical mock profiles, not
qualification of backend durability, RLS, native storage or real purchases.
Run selections after the explicit `run` argument, for example:
`mise exec -- npm run test:testerarmy -- run --grep 'account allowance'`.
The optional `E2E_WEB_PORT` pin is ignored for native targets.

Other coverage: Dreamer onboarding/empty-save/draft mode continuity; Lucid
required intention/experience and entry to sleep settings; Meditation onboarding,
restart persistence and tabs; generated site homepage/internal navigation.
Native counterparts exercise the explicit invariants in [NATIVE-MATRIX.md](NATIVE-MATRIX.md)
on identified Release builds. Browser-only assertions remain covered on the web;
the verify:pr and verify:release gates still apply. Native gaps are explicit
limits, not automatic blockers for unrelated functional work or adoption.

Lucid also checks dark time-field contrast, nondefault sleep times surviving a
reload, full tab and shortcut labels at 320/360/390 pixels, light/dark programs,
beginner WBTB restrictions, shared account-form validation, two morning captures
persisted in Journal and their confirmed sign linked to both Atlas sources,
and stabilization/SSILD pause and resume after reload. Browser locale is French
for this suite. These mock-service browser journeys do not qualify native Lucid.
The manual Lucid visual script [`manual/lucid-visual-journey.mjs`](manual/lucid-visual-journey.mjs)
remains: it
runs from a browser REPL, with no runner (see the
Lucid visual corrections (Git history)).
Native Lucid runs here (`lucid.mobile.e2e.ts`).

## Complete verdict and immutable evidence

Every invocation has a fresh UUID output under
`tools/e2e/.e2e/<product>-<platform>/<timestamp>-<pid>-<uuid>/`; collisions never
overwrite prior evidence. `sdk.log` and each managed server's `app.log` are inside
that output, so all locale/flag partitions stay in the local `tools/e2e/.e2e/`
tree, outside Git. `evidence.json` carries exact command, campaign/context, pins,
test source, build receipt and requested media. `source-start.json` / `source-end.json` retain
path→SHA inputs without raw diffs. `installed-start.json` / `installed-end.json`
identify the installed binary. `files.json` hashes output files written before the
final `end.json`; these two manifest files are deliberately outside that file set.

Keep one canonical output and compact handoff with source/build/device, verdict,
exact rerun and the media needed to understand the outcome. Complete logs stay
local when useful for diagnosis; private data is not uploaded without authorization.
Use the existing runner and campaign collector rather than copying and fully
rehashing the same media at every handoff/status update. Repeat integrity work
when bytes are transferred, inputs change, corruption is suspected or a required
release check needs it. This does not remove the runner's identity, artifact or
final verdict checks. Optional video need not be enabled to qualify screenshot/UI
journeys; media actually requested by a body remains required for that run.

Browser fixtures may perform only their public `browser.route`, `browser.setViewport`,
`browser.emulateMedia` and `browser.addInitScript` setup before the first `app.open()`. UI actions before that
open are refused; native ordering stays strict. SDK exit0 alone is insufficient. A qualified run needs the exact fresh report,
runner/engine/target/agent/source/origin, unchanged inputs, zero model use, every
selected runnable pair passed once, native `app.open()` first, complete cleanup, no
secondary errors, and intact declared/requested artifacts. A body requesting no
media and declaring none still keeps its trace page. A missing trace page or
requested video is refused. Source/output/install/lock failures are independent final checks;
primary SDK failures and SIGINT130/SIGTERM143 retain priority over secondary errors.
After process completion the wrapper releases only its own lock, including when
resource cleanup is failed/missing. `resourceCleanup` records that limitation and
the final verdict remains nonqualifying; no unknown session/recorder is killed.
`qualification.json` records SDK validation; only final `end.json` exit0 completes
that invocation. Preserve both when reporting its verdict. It also copies the
report's `run.changes` and `run.filters`: what a `--changed-since` run judged and
what each filter left out. A filter with an `outcome` (`failed`, `timed-out`) left
nothing out, so every candidate ran; the wrapper prints that on the console.

While the SDK runs, the wrapper keeps a 1 s heartbeat. A gap of 30 s or more means
the whole host stopped running processes (a VM snapshot or pause, heavy memory
reclaim), so attempt deadlines expired with nothing running. `end.json` lists each
gap in `hostStalls`, the console prints it, and a failed run also gets the secondary
error `HOST_STALL`. It never turns a failure into a pass and never fails a pass: rerun
the campaign on a quiet host and judge that run. A failure that shows no host stall is
the app's or the test's.

For a browser campaign set one unique `E2E_CAMPAIGN_ID` on every invocation,
then run `node tools/e2e/run.mjs <product> web collect` locally.
`--shard <index>/<total>` splits one context into contiguous slices when needed;
collect their finalized evidence under the same campaign ID. A missing or failed slice leaves the union
incomplete, so collection fails. The collector revalidates reports, artifacts and final
receipts and writes `campaign.json`: the actual passed union uses target/test/agent
identity, with contexts, repeats, selected skips and exclusions kept separately.
Dreamer requires EN/FR/DE with stories ON and EN with stories OFF. A failed or
missing context cannot produce a complete campaign. Do not infer a union from a
large selected count or include old unrelated reports. The current qualification
reference is the exact immutable `campaign.json` and its command/source, not an
old static pass count in this README.

The generated site has explicit canonical outputs from `docs:build`:
`docs-src/static/js/experience/` (including hashed chunks) and the served `docs/`
tree. The runner snapshots their bytes separately after the canonical build;
changes during tests fail. Source files elsewhere remain inputs. Generated tracked
changes remain visible as dirty state; no global clean or forged clean receipt is
used. Start/end snapshots detect persistent changes, not a transient mutation
restored between them.

`npm run test:testerarmy:guards` exercises observed failure modes with public
synthetic fixtures, without starting an engine or device. These controls supplement
real journeys and never establish application or physical qualification.

Agent goals can be added with an authorized model provider, one goal per call
and exact critical-outcome assertions. No provider is configured by default.
This package pins `@e2e-dev/decision` (in `SDK_PINS` too) for one use only: the optional decision
filter of the PR parcours gate (`zones.mjs`, `decision-verdict.mjs`, installed
`docs/filters.mdx`, OpenAI `gpt-6-luna`), which stays off until `OPENAI_API_KEY` is set.
The model never receives `doc_web_interne/` or Markdown diffs. Its
`decisionExecutor` for `agent.act` is not configured; exact journeys require no
model dependency.
Use a provider barrier when replay must never call a model; strict cache alone
does not forbid a call on a cache miss. Existing backend and local verify
checks remain until an explicitly reviewed pipeline change. Still-relevant
assertions remain until their replacement passes; obsolete historical criteria
may be revised with their current product reason and old result preserved.
A listed or
typechecked test is not evidence that the user journey passed.

## agent-device inspection and live exploration

The host CLI and the official `agent-device` Codex skill are installed. This
package pins `agent-device` 0.21.44 for its local CLI and the mobile engine
through a targeted dependency override. A globally installed CLI may have a different version; the guarded
package commands use this local pin. Read its version-matched `help workflow`
or `help debugging` for specialized work. Use exact compatible pins for a measured
upgrade, not a floating `@latest` runtime or a global engine replacement.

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
The receipt is the one for the Release already installed on that device, and its
binary must still exist in that build output: inspect and mcp check the installed
app against it after taking the device lock (`--release-receipt <path>` after the
platform does the same). The path is absolute or relative to the directory the
command runs from (from `apps/meditation`:
`../../tools/e2e/.e2e/meditation-android/<run>/release.json`), and the checkout's
app and native input hashes must still match the build: a source change needs a
rebuild. Inspection opens the installed Release app, retains its
initial UI tree and a PNG, then closes the session. It neither installs nor
clears app data, and it is not a passed E2E test. Evidence stays in the existing per-run output tree.
The same device lock covers inspection, tests and the live MCP process.

The MCP entry uses `e2e mcp` with one session and the fixed native target. It
provides `open_session`, `call` (`observe`, `locate`, `tap`, `run_code`,
`screenshot`, etc.) and `close_session`, without configuring a model. Call
`observe` after opening to get the screen's nodes. Copy the locator line from a
successful action and use `run_code` to try its destination assertion. Launch it through the package
script; direct `e2e mcp` or raw device commands bypass repository ownership
checks. Close the live session before running a test. Turn a reproduced issue
into an exact TesterArmy journey under `tests/`; retain existing coverage.

Physical-phone automation remains outside these disposable test targets. An
explicit device work package must use the existing shared device protocol and
app-specific profile. On an iPhone it also needs pairing, Developer Mode and
runner signing. No native build, reset, provider call or hosted session is added
by these inspection commands.

Selection flags may narrow a run, but config, target, worker and output overrides
are refused before device preflight. Use the explicit product/platform entry.
The run-only budgets `--max-failures <n>` and `--max-duration <ms>` stop a red run
early: the tests running end interrupted, those not started are skipped with cause
`failure-limit` or `time-limit`. The first keeps the failures' exit code, the second
exits 1 with `RUN_TIMEOUT`. `list` refuses them. A passing run never reaches its
budget, so its qualification is unchanged; a budgeted run is not kept as the
duration history. The PR gate passes `--max-failures 3` to each of its runs and
the full campaign's persona step `--max-failures 2`.

## Red runs, liveness and interrupted campaign evidence

Local web SDK runs keep complete stdout/stderr in each immutable `sdk.log`.
When stdout is a terminal, a fixed, queryless console line every 60 s says only that
this runner's own SDK child is still open and its elapsed time; it does not claim
test progress. It stops on close/finally and never forwards SDK/app content. A pipe
gets no such line. Matcher/action/lifecycle/retry budgets are unchanged. CircleCI no
longer launches these campaigns.

A red run prints a digest to stderr after `end.json`, before the final
`E2E evidence:` line, and never writes it into the sealed output. It reads only this
run's own report: one line per failed, timed-out or interrupted test with its file
and line, error code and `trace.md` path, then the `failure-limit`/`time-limit`
skip counts, the run's error codes, the `summary.md` path and the exit split
between the SDK and the wrapper's coded refusals. It holds no error message or app
log, which can quote the user's text; a trace path carries the SDK's slug of the
test title, written by the developer. It stops at about 20 lines.
`verify:pr` and `verify:release` delete their isolated copy when they end, traces
included: the digest's codes and lines remain in the terminal. Keep the copy with
`VERIFY_LOCAL_KEEP_FAILED=1` or by rerunning the same command with `-- --keep`
(`verify:pr`, `verify:release` or `verify:release:site`), or rerun the check in the
main checkout, for example `npm run test:e2e:parcours` / `test:e2e:smoke` for the
PR gate.

`web collect` still requires all exact current contexts and complete finalized
proof for qualification. After an interruption it inspects each owned campaign
candidate independently and writes `campaign-incomplete.json` with `qualified:false`,
missing proof files, SDK/wrapper exits and hashes of the available report/log bytes.
It returns nonzero and never writes a qualifying `campaign.json`. The original
reports, logs and partial media remain in the output directory; an interrupted
ZIP/video is not claimed complete. No SDK test or app is launched by collection.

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

Receipt qualification also binds Metro to the clean checked-out source, resolves the device
name to the inspected physical UDID and checks source/profile stability at completion.
A purchase continuation requires `--resume-attempt <id>` within 15 minutes, an explicit
attempt-bound `purchase-attestation.json`, and a native PURCHASE matching RevenueCat's
`store_transaction_id`. A renewal or stale state is refused. See the runbook for the private
attestation fields. Run `mise exec -- node --test tools/e2e/iphone-sandbox-guards.test.mjs`
for the documented unsafe-device/stale-evidence counterexamples without touching a phone.

### PR #633 collection native qualification

Run the `pr633-collection` tag on an identified owned `mock-persistent` Release.
The journey saves a fresh story, returns to the journal, reveals a card, closes it
and reopens it; Android also runs with a cold image cache and airplane mode,
restoring connectivity in `afterEach`, which also runs after a failure or timeout.
Inspect the retained screenshots and verify the full 720 px source through the
native cache or image-decoder trace; an accessible image wrapper alone does not
prove the artwork loaded.

The saved-dream journey uses one ordinary locator tap and asserts the journal
immediately after it; a second tap or an app restart must not stand in for that
outcome. The native capture seal owns the arrival animation, so the stack does
not add another transition over that handoff.
