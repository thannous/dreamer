# SDK version notes

What each TesterArmy SDK version changed for this harness, newest first. The versions
the harness runs today are the pins of [package.json](package.json); how to adopt a new
one is in the [README](README.md#upgrading-the-sdk).

## 0.26.1 dependency update

### Browser and compiler

Playwright and the web engine's Playwright Core resolve to 1.66.1. Chromium
161 can report a ready painting while its cloned textures are still decoding.
[Site checks](site-fixtures.ts) await each active copy before sampling pixels.
Run the site campaign after building the site to exercise the full gallery.

The [ID guard](test-ids.test.mjs) now walks the same Oxc parser version as
the runner. TypeScript 7 checks the journeys without a second compiler.

### Transitive dependencies

The overrides in [package.json](package.json) also align the AI SDK,
MCP server, Oxc packages and image bindings. Check optional platform
packages against the lockfile as a host install can omit them. For the WASI
image build, verify a PNG and JPEG round trip with the stable Emnapi packages.

Two local adapters preserve the APIs the Vercel clients consume. [Execa](compat/vercel-execa/index.cjs)
bridges the callable CommonJS export and cancellation option. [XDG](compat/vercel-xdg/index.cjs)
retains the dotted profile name and Windows paths. Keep the adapters linked
in both setup and the install benchmark. Remove each when its consumer
supports the new API. Run `npm run test:testerarmy:guards` for the
[offline integration checks](dependency-compat.test.mjs).

### Mobile driver

Mobile 0.13.1 declares `agent-device` 0.21.45. The npm override pins it to
0.22.7 alongside the CLI. [Qualification](qualification.mjs) rejects a separate
driver under the engine. [The version check](qualification.test.mjs) allows
only this specific mismatch and loads the installed engine's imports.

The 0.22 Node client attaches to an existing daemon. [The runner](run.mjs)
starts one with the resolved Simlock environment or a private directory for
a named emulator or simulator, then stops it before releasing the device.
Run `node --test tools/e2e/simlock-native.test.mjs` to check CLI and Node
routing with a synthetic lease. A real mobile journey remains necessary
to verify app behavior and cleanup on a target.

For the two manual, owner-approved phone configurations
(`e2e.native-performance.config.ts` and `e2e.iphone-dogfood.config.ts`),
the SDK now needs a daemon before launch. From `tools/e2e`, after setting
the required device approvals and selecting one of those files as
`APPROVED_CONFIG`, use the same [private driver](native-driver.mjs) as the
sandbox runner. The helper stops the daemon even on failure or interruption.

```sh
node --input-type=module <<'JS'
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { withPrivateDriver } from './native-driver.mjs';

const env = { ...process.env };
await withPrivateDriver({ cwd: process.cwd(), env }, async track => {
  const child = spawn(process.execPath, [
    'node_modules/e2e/dist/cli/bin.js', 'run', '--config', env.APPROVED_CONFIG,
  ], { env, stdio: 'inherit' });
  track(child);
  const [code] = await once(child, 'close');
  process.exitCode = code ?? 1;
});
JS
```

## 0.26.1

- Runner and Core use 0.26.1, web uses 0.17.2 and mobile uses 0.13.1.
  Keep `agent-device` at the mobile engine's exact dependency (0.21.45).
  Playwright and the web engine's resolved Playwright Core both use 1.66.0.
  The existing AI SDK clients use `ai` 7.1.15 and `@ai-sdk/openai` 4.0.141.
- Run `npm run test:testerarmy:typecheck` from the repository root.
  It selects TypeScript 7.1.2 explicitly because npm can link the legacy
  compiler to `.bin/tsc`. The ID guard still reads the syntax tree via
  [Microsoft's compatibility package](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/).
  Run `node --test tools/e2e/test-ids.test.mjs` to check the guard independently.
- For an intermittent failure, set `VERIFY_LOCAL_KEEP_FAILED=1` before the
  [local checks](README.md#red-runs-liveness-and-interrupted-campaign-evidence)
  and preserve the failed run's report and traces privately before retrying.

[SDK releases](https://github.com/e2e-inc/e2e/releases) · [CI guidance](https://e2e.com/docs/ci)

## 0.26.0

- `e2e` and `@e2e-dev/core` are 0.26.0, web 0.17.1, mobile 0.13.0 and
  `agent-device` 0.21.44. The installed SDK check now includes Core. The matcher
  and engine still resolve Playwright 1.65.1.
- The SDK's `.not` matchers succeed on the first satisfying read. iOS consent
  journeys that depended on the modal staying out of the tree now wait for
  stable dismissal explicitly before touching the control behind it.
- On native, `getByText()` reads the displayed text when a node also has an
  accessibility name. The new built-in `services` fixture also means helpers
  should declare the fixtures they use, especially when constructing inputs
  by hand.
- The Lucid ambience retry waits for the matching GET with
  `browser.waitForRequest()` and still verifies that playback resumes. The
  Dreamer native drawer scrolls to the bottom with `locator.scrollTo()` before
  opening All settings.
- MCP sessions return a summary on opening. Use `observe` for the node list
  and `run_code` for a destination assertion.
- The backend product's disposable Supabase stack is a `defineService` service
  instead of a wrapper around the runner; the app profile comes from
  `env: ({ services }) => ...`. The runner stops services before the report, and a
  service that fails to stop turns a green run into exit 3 (`SERVICE_STOP_FAILED`),
  which is how a failed or skipped TI528 qualification fails the run. Worker fixtures
  are torn down before the browser, so route handlers capture what they read.

[e2e 0.26.0](https://github.com/e2e-inc/e2e/releases/tag/e2e%400.26.0) ·
[web 0.17.1](https://github.com/e2e-inc/e2e/releases/tag/%40e2e-dev%2Fweb%400.17.1) ·
[mobile 0.13.0](https://github.com/e2e-inc/e2e/releases/tag/%40e2e-dev%2Fmobile%400.13.0)

## 0.25.0

Adopted together with web 0.17.0, mobile 0.12.9, `@e2e-dev/core` 0.25.0 and
`agent-device` 0.21.42 (released 2026-11-25); decision stays 0.3.4. Web and mobile
ask for `@e2e-dev/core` >=0.25.0 as a peer, so the package now pins it directly
beside the runner. Mobile 0.12.9 is built on `agent-device` 0.21.42, and the
override hands it the direct pin, so that pin moves with it.

- **Built-in `request` fixture** (breaking upstream). `TestFixtures` now holds
  `request`. The native helpers that take a hand-built
  `{ app, screen, device, platform }` type it as
  `Omit<TestFixtures, 'agent' | 'request'>`; no test acquires `request`, and no
  project fixture is named `request`.
- `expect.poll`'s `interval` is deprecated (removal no earlier than 2027-04-01):
  `waitUntilStill` and the iPhone sandbox purchase wait pass `intervals: [ms]`,
  the same pause.
- Web 0.17.0 reads a string pattern of `browser.route`, `unroute` and
  `waitForResponse` as a Playwright URL glob (`?` literal, `{a,b}`, a relative
  glob resolved against the app URL). Every string pattern here is absolute or
  starts with `**/` and holds no `?` or `{`, so each matches the same requests.
  Raw Playwright `page.route` and `context.route` were already Playwright globs.
  Web also launches Chromium with its OS sandbox on macOS by default.
- The `requires` test option is gone (`platforms` replaces it): no test used it.
  A fixture that extends another no longer inherits its scope or `auto`: no
  fixture here extends a built-in or an earlier fixture of the same name.
- Without an interactive reporter, test output goes to stderr and stdout holds
  only the reporter's: `run.mjs`, `zone-filter.test.mjs` and the collection read
  `e2e list --reporter json` from stdout, and `sdk.log` keeps both streams. The
  reporter `plan` event is deprecated for `collected`; no custom reporter exists here.
- A `report-1` skip may carry the cause `fixme` or `todo`. `failureDigest` counts
  only `failure-limit` and `time-limit`, so the new causes change nothing.
- `e2e mcp`'s `run_code` runs JavaScript on the test API. Recorded journeys stay
  on `run.mjs`.
- Mobile 0.12.9 / agent-device 0.21.42: on iOS, `device.dismissKeyboard()` drags the
  keyboard away instead of pressing Hide Keyboard or Done, Enter sends one Return
  to the focused input, and a fill reaches only the input a tap there reaches.
  The sign-in helper in `native-backend-fixtures.ts` and
  `dreamer-essential-capture.mobile.e2e.ts` call `dismissKeyboard()` on iOS, so a
  native campaign qualifies this version before a native result relies on it.
- New APIs, not yet used here: `toBeInViewport`, `toBeEditable`, `toBeEmpty`,
  `browser.setNetwork`, `device.isKeyboardShown()`, `e2e run --device`.

[Official 0.25.0 release notes](https://github.com/e2e-inc/e2e/releases/tag/e2e%400.25.0)

## 0.24.0

- The runner now resolves extended fixtures on demand. Dreamer’s parity tests
  register the network guard and the standard journey opening as automatic fixtures.
  The opening declares its dependency on the guard, so the browser is isolated
  before navigation. Backend API journeys retain their automatic guarded browser
  context. Page access and the three disposable accounts are acquired by the tests
  and fixtures that name them.
- Web and mobile journey callbacks declare the fixtures they use. Lucid’s weekly
  review uses `test.each` for control and sleep debt. The rows preserve their
  individual titles and assertions in collection, traces and retries.
- The runner extracts the engine contract into `@e2e-dev/core`. The supported web
  and mobile adapters, decision filter, browser matcher and device driver move
  together, at the versions [package.json](package.json) pins.
- `e2e mcp` serves live inspection. The upstream `run_tests` MCP tool was removed.
  Recorded journeys continue to use `run.mjs`. The SDK also adds `toHaveRole`,
  worker fixtures and a standalone engine API.

[Official 0.24.0 release notes](https://github.com/e2e-inc/e2e/releases/tag/e2e%400.24.0)

## 0.23.1

Adopted together with web 0.16.0, mobile 0.12.7, decision 0.3.3, agent-device 0.21.37
and the matcher Playwright 1.65.0 (released 2026-11-13). These five move as one:
decision 0.3.3 and web 0.16.0 ask for e2e 0.23.1, and an older runner refuses a
filter's `relevance` key and drops the whole filter.

- A test filter may score the tests it keeps (`relevance`, 0 to 1). With
  `--changed-since`, each target starts its likeliest files first, in bands at 75,
  50 and 25 %. `parcoursTouches` now scores a journey whose own file changed 1, a
  journey of a touched zone 0.75, and a parcours the model brings back with the
  model's score (0.5 when it gives none). With the PR gate's `--max-failures 3`
  a broken journey shows and stops the gate sooner. Scores never leave a test out.
- `decisionFilter()` returns those scores; `decision-verdict.mjs` keeps them with
  the cached verdict so `e2e list` and `e2e run` order the same way.
- `e2e run` keeps `<output>/timings.json`, smoothed over recent runs.
  `duration-history.mjs` now seeds that file into each new output directory and
  keeps it after a full run, instead of planting the previous `report.json` there
  (and deleting it when the run wrote none). The first run after this change has
  no timings history yet and starts in collection order.
- An app command that exits after readiness, even with code 0, now fails the run.
  Every managed command here stays in the foreground.
- Web 0.16.0: `headers` and `basicAuth` reach the app's own origin only
  (`credentialOrigins` lists others). `webEngine` passes `headers: {}` only to
  block service workers, so nothing changes. The `browser` fixture gains tabs
  (`tabs()`, `newTab()`, `waitForPopup()`); actions wait for an element to leave an
  `inert` subtree.
- Mobile 0.12.7: a test's own swipe and scroll skip agent-device's post-gesture
  wait (up to 3.5 s each, ignored by 0.21.36); the first tap within 2 s re-reads the
  control until two reads agree. A node under the soft keyboard counts as hidden
  and a tap the keyboard covers fails `ACTION_FAILED` naming the cover. Each
  device's prepare logs its boot and runner times. A native campaign qualifies it.
- PNG decoding moves to `@napi-rs/image` (screenshots 4 to 12 times faster, about
  20 MB more install).

## 0.23.0

- `test.fail` (or `{ fail: 'reason' }`) marks a test expected to fail: its failure
  is reported `passed` and a pass fails with `UNEXPECTED_PASS`. Qualification
  refuses such a result (`EXPECTED_FAILURE_NOT_PROOF`), so it never counts as a
  journey proof. No test uses it; a confirmed bug stays a red `bugbash` repro.
- `e2e doctor` checks that a run can start (config, browser build, agent-device,
  toolchain, devices, app build, models) without starting one:
  `npm run test:testerarmy:doctor` runs it through `run.mjs`.
- `inputValue()` on a node with no value and `isChecked()` on a node with no
  checked state now throw `ACTION_FAILED` instead of returning `''` or `false`.
- Mobile 0.12.6: snapshots and screenshots run within the timeout of the call
  that takes them, so a stalled device fails the step with `ACTION_FAILED`
  instead of the test timeout; `waitFor` and `expect` give their last snapshot
  extra time. Rerun the platform once before diagnosing such a failure.
- The `list` reporter prints each test as it finishes when stdout is not a TTY
  and ends with a `Failed` row per failure; failures and `.e2e/summary.md` quote
  the app's first 3 errors, redacted. `run.mjs` writes SDK output to `sdk.log`,
  so the terminal keeps the red-run digest, which quotes no app text.
- The explore planner tries another lens instead of finishing while steps
  remain, so a bug-bash charter usually ends on `step-limit`; with every step
  passed that is a complete charter. The agent gains `resize_viewport` (web).
- `app.baseUrl` never ends with a slash (every use here is `new URL(…, baseUrl)`),
  `timeout: 0` on a call means "until the test timeout", `route.fetch()` gains
  `body()`, and `e2e mcp` adds `run_tests` and `screenshot { path }`. A
  `run_tests` result is not evidence (it bypasses `run.mjs`); never start one beside
  an open native session.
- Engines run over the new engine protocol, still in the runner's process for
  `web()` and `mobile()`, so the matcher preload, the network guard and the
  service-worker probe are unchanged.

## 0.22.0

- A secret fill no longer stops the model's screenshots (#1437, breaking
  upstream). Secure fields stay masked in captures and secret values stay
  redacted from text, but a model step after a fill now sees the screen. No step
  here combines the two: ordinary regressions make no model call (qualification
  refuses any token), personas sign in through mock profiles, and the journeys
  that type a password (native `credentials.user(...)`, web local-backend
  accounts) use no model. A future model journey that signs in must use
  disposable test accounts.
  `StepExecutorContext.pixelsTainted` is gone; nothing here read it.
- A test whose cleanup fails now ends the run with exit 3 and is named in the
  summary (#1233). `run.mjs` already refused such a report (`cleanup` other than
  `complete`); now the SDK exit code says so too and no `qualification.json` is
  written.
- Mobile 0.12.5: a step on a control the keyboard is moving waits for it to land
  (#1297), a locator whose target changes during the transition wait or a newer
  snapshot is resolved again (#1300, #1413), `fill` and `clear` re-read the field
  first (#1410), and `press('Enter')` taps an unfocused field before the key
  (#1421). It depends on `agent-device` 0.21.35 itself; the override gives it the
  direct 0.21.36 pin (above). The iOS keyboard helpers in
  `native-backend-fixtures.ts` and the 44 pt tab clearance stay until a native run
  shows they are no longer needed.
- Locators take `filter({ hasNot, hasNotText })` as in Playwright (#1334, #1037),
  and `toHaveCount(0)` reads a locator under a closed frame as zero (#1354).
  `agent.assert` and `agent.waitFor` take `params` like `agent.act` (#1463).
- Web 0.15.4: `web()` targets accept `app.permissions` grants such as
  `clipboard-read` (#1429), `browser.waitForDownloads()` collects several files
  (#1048), `route.fetch()` reads the upstream response in a handler (#1044), and
  screenshots no longer edit inputs' inline style to hide the caret (#1288). The
  share journeys keep their scripted clipboard, which also covers a refused copy.
- `app.startRecording()` and `app.stopRecording()` film one span of a test that
  sets `{ video: 'off' }` (#1381).
- `e2e mcp` sessions get `run_code`, which runs test lines such as an `expect`
  on the live screen, and `open_session` takes a `test`
  (`tests/<file>.e2e.ts:<line>`) to run it and stay on the screen where it
  passed or failed (#1315, #1316). A config tool named `run_code` is refused;
  none is defined here.
- `--reporter ''` is a usage error (#1351); `run.mjs` and the bug bash always
  pass named reporters.
  See the [official changelog](https://github.com/tester-army/e2e/blob/main/packages/e2e/CHANGELOG.md#0220).

## 0.21.3

- `app.screenshot()` returns the absolute path of the file it wrote, not a path
  relative to the attempt directory (#1326). The iPhone sandbox flow records that
  path as `sheetCapture` and checks that it is absolute; the purchase attestation
  takes it as is.
- `app.screenshot()`, `toHaveScreenshot()` and assertion and failure captures
  continue after a secret fill, with secure fields masked; the model still gets
  no pixels after the fill (#1218). No test here worked around the old stop.
- `e2e run` accepts `--action-timeout` and `--assertion-timeout` (#1310). `run.mjs`
  does not pass them through: a qualifying run keeps the config's timeouts.
- The web engine drives Playwright 1.64.1 and its Chromium; `npm run
  test:testerarmy:browsers` installs it. `@e2e-dev/mobile` 0.12.4 uses
  `agent-device` 0.21.29; this package overrides it with the pinned 0.21.35
  for the upstream iOS toolbar-occlusion fixes. The native evidence identifies
  the tested device and does not qualify every iPhone Duo layout.
  See the [official release notes](https://github.com/tester-army/e2e/releases/tag/e2e%400.21.3).

## 0.21.2

- With several workers, `--shard` counts a skipped test in one shard only.
  Failure summaries and trace pages name the step that actually ended the test.
- Web `scrollUntilVisible` no longer pauses 100 ms between swipes (web 0.15.2).
  Web 0.15.1 adds `browser.keyboard.down()`/`up()` for held keys and modifier
  sequences; `tap`, `double_tap` and `right_click` accept modifier keys.
- On Android, locators and `expect` keep waiting while the app reports no readable
  foreground content after a cold start (mobile 0.12.3). `getByTestId` falls back
  to a resource id without its `<package>:id/` prefix, so `toHaveCount(0)` can now
  find such a node. Mobile 0.12.2 maps iOS element types to roles for `getByRole`
  and keeps video, resets, settings, alerts and clipboard on the selected device.
- Cached actions record their model and a replay with another model is flagged;
  an iOS navigation-bar or Android toolbar title change makes old recordings
  `REPLAY_STALE` under `--strict-cache`. This harness runs with `cache: 'off'`.
  See the [official release notes](https://github.com/tester-army/e2e/releases/tag/e2e%400.21.2).

## 0.21.1

- Corrects CLI broken-pipe handling, timeout reporting and hosted-session deadline
  handling. The qualification report and trace format remain compatible.
- Adds `run()` from `e2e/runner` and an optional measured `keyboardVisible`
  observation. This harness keeps its existing CLI and engines; receiving mobile
  keyboard measurements requires a supporting mobile engine.
- Corrects MCP locator advice and the bug-bash skill's repro glob example.
  See the [official release notes](https://github.com/tester-army/e2e/releases/tag/e2e%400.21.1).

## 0.21.0

- Reads (`textContent()`, `inputValue()`, `getAttribute()`, `isEnabled()`,
  `isChecked()`, `boundingBox()`...) wait for one match until the action timeout
  instead of failing at once on zero matches. `isVisible()`, `isHidden()` and
  `count()` still answer from the current screen.
- One `agent.act` per atomic goal: two outcomes worth checking are two calls,
  each pinned by its own check, so a split flow fails at the goal that broke.
- `--max-duration <ms>` (config `maxDuration`) stops a run after that long;
  `E2E_CACHE_DIR` or `--cache-dir` lets worktrees share one replay cache.
- On the web, `web({ colorScheme, reducedMotion })` and
  `browser.emulateMedia()` set what `@media` rules read; a target `command`
  can name host variables to pass through with `inheritEnv`.
- The report shape and trace pages are the 0.20 ones; qualification is unchanged.

## 0.20

- A trace is a Markdown page per test, `results/<test>/trace.md`, on every
  engine, native included. There is no Playwright trace any more. Each page
  lists every step with the node it landed on, what an assertion read while it
  waited, the screen's changes and, on the web, what the app logged (console,
  uncaught errors, failed requests). Read it first when a run fails. The config
  keeps a page for every test (`trace: 'on'`), and qualification requires one
  for each passed test and hashes it with the other evidence.
- Screenshots, videos and downloads moved from `artifacts/` to
  `results/<test>/attempt-<n>/`; `failures/` is gone and `summary.md` links each
  failure to its trace page.
- `expect(screen).toHaveScreenshot()` compares the screen or one element with a
  committed PNG per target and OS (`<test file>-snapshots/`, named
  `<name>-<target>-<os>.png`, for example `<name>-dreamer-web-darwin.png`). No journey
  uses it. run.mjs runs the SDK with `CI=1`, so it never writes a baseline: a missing
  one fails and the capture is attached under
  `results/<test>/attempt-<n>/snapshots/<test file>-snapshots/`. A first one comes from
  a direct `npx e2e run` in tools/e2e (CI unset, as in the authoring `--watch` loop)
  or from that attached capture, reviewed and committed; rewriting one needs
  `--update-snapshots`, which run.mjs refuses. Each OS that runs the journeys needs its
  own reviewed file, with dynamic content masked. Adding one is an owner decision and
  needs a reviewed change.
- On a device, `device.setAirplaneMode(true)` takes an Android 11+ emulator
  offline (Wi-Fi and cellular); `setNetwork('offline')` cuts Wi-Fi only. Both
  are unsupported on an iOS Simulator. Restore the network in `afterEach`.
- `device.locator()` roles are agent-device kinds (`text`, `button`,
  `text-field`, `navigation-bar`), no longer iOS class names (`StaticText`).
- A test that records a soft failure and then calls `test.skip` now fails.
