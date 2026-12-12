# Project scripts

Run `npm run scripts:list` for the current command catalog. Add `-- --json`
when another tool needs structured output.

## Atlas pages: asset packs, handoffs, qualification receipts and review galleries

Run these commands from the repository root. See the [pack contract](lib/atlas-pack-contract.mjs),
[example pack](atlas-pack.example.json) and [fixture tests](test-atlas-tools.mjs).

```text
npm run atlas:pack --prefix apps/site -- --pack <pack.json> [--dry-run | --merge-manifest]
npm run atlas:handoff --prefix apps/site -- create --base <sha> --out <dir> [--run "<command>"]...
npm run atlas:handoff --prefix apps/site -- verify --envelope <file> [--allow-diverged] [--applied]
npm run atlas:receipt --prefix apps/site -- --run <run> --out <dir> [--revision <sha>] [--require-clean]
npm run atlas:gallery --prefix apps/site -- --pages <pages.json> --out <review.html> [--site-url <url>] [--manifest <file>] [--title <text>]
npm run atlas:tools:test --prefix apps/site
```

By default, packing writes images and a receipt. Only `--merge-manifest` changes the
site manifest. A handoff without the base and head can establish per-path content
only. Check ancestry separately. For a local gallery, use the [review example](atlas-review-pages.example.json).

### Rollout of the 240 symbols

Run `npm run symbols:rollout --prefix apps/site -- --out <dir> [--manifest <assets.json>] [--evidence-root <dir>]`
to generate the [JSON and CSV reports](symbol-rollout-report.mjs).
Record human QA, approval and publication in the [rollout registry](../docs-src/config/symbol-rollout.json).
Preserve stale decisions with their source and evidence. The report leaves the owner’s spreadsheet untouched.

Defects these journeys caught while being written: two imports within the same second gave the
same default receipt name, so the second was refused (the name now carries milliseconds and a
random suffix); a plain `git apply --check` accepts a patch over a file changed locally away from
its hunks, so the handoff compares each path's blob with the envelope instead; a `.cache` link
let the pack write its cache and receipt outside the repository, a staging `--output-root` let it
merge site URLs for files the site does not serve, an output folder reached through a link landed
inside the run it copied, an envelope announcing the wrong base passed while that base was
in the clone, and a folder alias to `docs/` let the review gallery write into the site (its check
was lexical). In a browser, the gallery's 2560 frame overflowed the stage by its two 24px paddings
less the 2px border it already deducted, so 46px of the page were cut off. Its fit now deducts both
paddings and the frame's borders.

## Local Android prerequisites

Use the Node/Deno versions from `mise.toml` and install dependencies in the actual
checkout. A local Android Release build also requires **JDK 17** and an Android
SDK including CMake (AGP defaults to 3.22.1). Long Windows paths need a Ninja
with long-path support: verify the actual `cmake/<version>/bin/ninja --version`,
not only the CMake version. The SDK's CMake 3.30.5 on this host still shipped
Ninja 1.10.2. Use an owned SDK/toolchain copy for experiments; do not replace a
shared installation. The benchmark records the actual toolchain used.
`JAVA_HOME` takes precedence over Java on PATH; the runner verifies that
executable before version synchronization, device access, prebuild or Gradle.
A missing, incompatible or unverifiable Java stops immediately with instructions
for setting `JAVA_HOME`. The runner does not install or switch JDKs automatically.

On macOS, select an already-installed JDK 17 with
`export JAVA_HOME="$(/usr/libexec/java_home -v 17)"`, then verify
`"$JAVA_HOME/bin/java" -version`. On other hosts, set `JAVA_HOME` to the installed
JDK 17 directory. `ANDROID_HOME` or `ANDROID_SDK_ROOT` locates the SDK; the shared
`android-tooling.js` resolver also checks standard host SDK locations for ADB.
Use `ADB_BIN` for an explicit executable.
Check `gh --version` before CLI-based PR operations, or use the connected GitHub
capability. Keep absolute tool paths in local configuration.

Inspect the canonical runner with:

```sh
mise exec -- npm run android:release:local -- --help
```

For local Android iteration, use `npm run android:iterate:local -- --abi x86_64`
in the app's isolated native checkout (select the actual target ABI). It still
runs Expo prebuild. SDK 58 recreates native folders by default; only a passed
matching context uses `--no-clean`. Its first or invalidated build keeps the clean Release flags;
only a previously successful identical native/profile/dependency/environment
context uses Gradle's build cache and daemon without `:app:clean`. The JS/assets
bundle task always reruns, so an asset-only edit cannot leave an old bundle
(React Native's declared file inputs cover JS/TS only). Native compilation can
still be reused. RN Gradle retains its native `--reset-cache` bundle option;
the measured Metro transform reuse (Git history)
belongs to the web validation harness.
A failed/interrupted build,
changed context or corrupt state forces a clean build. The checkout lock refuses
concurrent native builds; verify that the recorded PID and its build descendants
have stopped before removing a stale lock.
The result ends in `-iteration.apk` and cannot qualify a TesterArmy Release
receipt. `android:release:local` keeps its clean/no-cache/no-daemon defaults.
Do not combine `--incremental` with `--reuse-native-project`. Installation is
still explicit and keeps the existing device, package, signing and data guards.

Requested native implementation/QA includes its necessary local build, compatible
installation on an owned disposable QA target and isolated Expo native generation.
Check SDK/profile inputs first; reuse a compatible existing `android/` through
`--reuse-native-project`, otherwise generate explicitly with `--no-install` in
the isolated worktree and retain its input identity. Do not ask again for that
same local scope or regenerate another task's checkout. Never run a build merely
to repair tool discovery. Personal data, destructive installs, new providers/budgets,
EAS and Store/publication remain separate boundaries. Distribution builds use
`release:build`; local debug-signed APKs do not qualify a Play update.
