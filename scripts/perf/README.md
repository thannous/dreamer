# Dreamer performance measurements

These are operation-level comparisons against `5a7930657`. They exercise the app's code with synthetic data. The candidate includes an upstream editorial change that added 128 bytes to the short symbol index. They do not measure production traffic, device battery life or a Store download.

## Reproduce the journal benchmark

Use the repository's pinned Node version and installed dependencies. Run the same [harness](./measure-journal.mjs) from the root of each revision. To compare with an older checkout, pass the absolute path of the new harness while keeping the old checkout as the working directory.

```sh
mise exec -- node --expose-gc scripts/perf/measure-journal.mjs 200 31
mise exec -- node --expose-gc scripts/perf/measure-journal.mjs 5000 31
```

The fixture models an account with French entries, analyses, chat history and revision IDs. The entry counts are starting sizes. The capture test adds one entry per iteration, including warmups. A capture prepends a row, a favorite replaces one and a refresh races a local capture and a server edit. The restart case opens a fresh store, loads the account cache outside the timer, then reads a separate, unchanged server checkpoint and saves the resulting cache. It also checks the reopened records and SQLite integrity.

Each operation gets three warmups. The script reports medians and p95. Thread CPU excludes time spent on other threads. Heap delta measures V8 heap growth between two samples and is sensitive to garbage collection. SQLite row counts include the scope revision. The harness truncates the write-ahead log (WAL) before each write, then measures its length. This estimates write traffic. The saved journal keeps all entries.

### Journal results

Local Node 26.13.1 on Apple silicon, 31 timed samples per operation on each revision. Times in this table are milliseconds, shown as median / p95. The application functions come from the working directory. Native bridge time is excluded.

| Operation | Entries | Before | After |
| --- | ---: | ---: | ---: |
| Save a capture | 200 | 1.437 / 1.683 | 0.245 / 0.355 |
| Save a capture | 5,000 | 43.009 / 65.086 | 0.481 / 0.795 |
| Toggle favorite | 5,000 | 2.477 / 2.925 | 0.292 / 0.436 |
| Unchanged refresh after restart | 200 | 1.146 / 1.272 | 0.187 / 0.274 |
| Unchanged refresh after restart | 5,000 | 31.304 / 38.501 | 5.486 / 6.295 |
| Merge a refresh during capture | 200 | 0.397 / 0.467 | 0.051 / 0.073 |
| Merge a refresh during capture | 5,000 | 135.091 / 140.481 | 1.019 / 1.253 |
| Replay 50 offline edits | 5,000 | 2.527 / 3.082 | 0.474 / 0.613 |
| Type “foret” | 5,000 | 2.196 / 2.743 | 1.221 / 1.521 |
| Compute all-time trends | 5,000 | 8.382 / 9.350 | 4.971 / 5.591 |
| Compute 30-day trends | 5,000 | 2.902 / 3.357 | 1.659 / 1.902 |

For 5,000 entries, median capture CPU fell from 41.537 to 0.465 ms, sampled heap growth from 7,126,512 to 56,032 bytes and WAL length from 6,987,552 to 16,512 bytes. The capture changed two rows instead of 5,020. The unchanged refresh changed zero rows instead of 5,001. CPU for the concurrent merge fell from 134.837 to 1.026 ms.

The same harness uses the real PostgREST query builder with an in-process fixture for the transfer comparison. For 110 gaps on a 500-entry page, gzipped response bodies fell from 33,640 to 17,690 bytes at the cost of a third request. Zero, one and 500 gaps had unchanged request counts and body sizes. The fake transport measures no network latency.

Separate paired Hermes probes on a Pixel 9 emulator (Android API 37) exercised Expo SQLite and the journal functions in a dedicated local Release test entry. For 5,000 rows, median capture time fell from 142.9 to 6.8 ms and the concurrent merge from 2,528 to 5.0 ms across 11 pairs. The restart probe took 328.2 and 23.2 ms across nine pairs. With one device-only transcript, it took 330.1 and 40.1 ms. Both probes checked the reopened stores and database integrity. Emulator results vary with host load and exclude app navigation.

## Reproduce the browser comparison

Build both exports with the same profile. For a guest measurement use a clean, keyless environment with `EXPO_NO_DOTENV=1` and `EXPO_PUBLIC_MOCK_MODE=false`. For the interaction suite use the repository's mock profile with `EXPO_PUBLIC_MOCK_PERSISTENCE=true` on both revisions. Use `npx expo export -p web --output-dir <path>` on the old revision and `node scripts/export-web.js <path>` on the new one. Use the wrapper to include the per-language readings.

```sh
mise exec -- node scripts/perf/measure-web-fluidity.mjs \
  --dist "$NEW_GUEST" --baseline-dist "$OLD_GUEST" --label guest \
  --resources 1 --media 1 --dpr 3 --cpu 4 --mbps 10 --latency 50 --runs 10
mise exec -- node scripts/perf/measure-web-fluidity.mjs \
  --dist "$NEW_MOCK" --baseline-dist "$OLD_MOCK" --label interaction --runs 6
```

The [browser harness](./measure-web-fluidity.mjs) alternates which build goes first. Resource runs warm the local server's Brotli cache, then open a fresh Chromium context per visit at 390 × 844. Startup ends when the intro action appears and the splash is gone. The reading timer runs from clicking Water to the full text appearing. Same-origin body bytes accumulate from navigation and exclude headers. Heap samples follow forced garbage collection. External images use stand-ins, with their sizes counted separately from the [media manifest](../../docs-src/config/site-media.json) once per requested URL. The timings exclude real CDN and image decoding costs.

### Guest results

Medians of ten pairs in Chromium 160 at 10 Mbps, 50 ms latency, 4× CPU throttling and device pixel ratio 3. Time measures each action. Bytes and heap are cumulative at each destination.

| Destination | Ready before → after | Same-origin encoded bytes before → after | Retained JS heap before → after |
| --- | ---: | ---: | ---: |
| Introduction | 3,337 → 2,320 ms | 2,682,801 → 1,664,318 | 14,270,338 → 12,654,118 |
| Dictionary | 387 → 382 ms | 3,149,912 → 2,048,948 | 23,316,224 → 20,397,776 |
| Water reading | 1,375 → 395 ms | 4,524,158 → 2,249,942 | 31,216,618 → 22,847,442 |

The introduction and reading were faster in all ten pairs. The dictionary opened faster in five. The 95th percentiles for startup were 3,567 and 2,544 ms, and those for opening the reading were 1,586 and 512 ms. With only ten visits these are also the maxima.

Through the reading, unique artwork URLs fell from 27 to 8, representing 2,539,708 and 733,613 catalog bytes. Same-origin requests increased from 38 to 39. The full reading now has its own request. The keyless build omits the unused payment SDK. Builds with a real web store key retain it.

### Interactions

Medians across six pairs of mock journeys at 4× CPU throttling. JS and layout times sum work during each action. Fractional counts are the midpoint of the two middle observations.

| Action | JS time (ms) | Layout time (ms) | React commits | Long tasks | Frames over 25 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Scroll Today | 83.9 → 85 | 70.3 → 59.9 | 7 → 7 | 0 → 0 | 0 → 0 |
| Scroll the journal | 78.4 → 75.4 | 0 → 0 | 13.5 → 14 | 0 → 0 | 0 → 0 |
| Scroll trends | 114.9 → 106.4 | 42.5 → 43.9 | 14 → 14 | 0 → 0 | 0.5 → 0 |
| Scroll Explore | 18.1 → 18.4 | 0 → 0 | 1 → 1 | 0 → 0 | 0 → 0 |
| Switch tabs | 226.6 → 204 | 0.6 → 0.2 | 89 → 90.5 | 0 → 0 | 1 → 0 |
| Scroll guides | 53 → 55.1 | 0 → 0 | 18 → 18 | 0 → 0 | 0 → 0 |
| Scroll the ritual | 20 → 20.4 | 0 → 0 | 3 → 3 | 0 → 0 | 0 → 0 |
| Open and close the first entry three times | 926.6 → 832.5 | 140.4 → 95.3 | 88.5 → 67 | 6.5 → 4 | 15 → 13.5 |
| Type and clear a search | 433.3 → 452.8 | 30.6 → 32 | 72.5 → 67.5 | 0 → 1 | 5.5 → 6.5 |
| Choose dictionary letters | 243.4 → 163.3 | 26.1 → 23.1 | 78.5 → 42.5 | 0 → 0 | 0 → 0 |

Entry navigation used fewer commits in all six pairs and less JS time in four. Choosing letters was faster in all six. Typing “forest” and clearing it used fewer commits in all six but took more JS time in three. The median of its paired JS differences was −0.02 ms and the median long task count increased. Scrolling and typing show no consistent speedup.

### Return visits

To isolate the [cache rules](../../vercel.json), both policies served identical candidate files. The control revalidated static files with ETags. The candidate kept content-addressed fonts, images, scripts, styles and readings fresh. The HTML still revalidated. Six pairs used local HTTP/1.1 at 10 Mbps and 50 ms delay, without CPU throttling or a service worker. External requests were blocked and the two telemetry scripts returned empty bodies.

| Visit through Water | Requests | Request + response bytes | Response bodies | First screen ready |
| --- | ---: | ---: | ---: | ---: |
| New profile | 39 → 39 | 2,284,322 → 2,284,358 | 2,249,942 → 2,249,942 | 1,922 → 1,941.5 ms |
| Return via recording | 38 → 5 | 127,681 → 97,140 | 92,887 → 92,887 | 807.5 → 612.5 ms |
| Repeat via recording | 38 → 3 | 34,870 → 2,450 | 0 → 0 | 792.5 → 364.5 ms |

The repeat visit avoided all 35 hashed-asset validations in every pair. The savings came from headers and request latency. Different HTTP versions, CDN behavior, cache eviction and site updates will affect these numbers.

### Offline use and export size

Build a keyless Dreamer export in a clean environment with `mise exec -- npm run build:web`. The [offline check](./check-offline-web.mjs) measures installation on a blank page to isolate the transfer budget. It then verifies online startup with workers blocked and opens the real entry point in a fresh Chromium profile. The page must register the worker automatically, preserve the sign-in popup and reopen a saved guest dream after the server stops.

```sh
for locale in en fr es de it pt; do
  mise exec -- node scripts/perf/check-offline-web.mjs dist "$locale" || exit 1
done
```

The original worker missed the shared startup chunk and could not launch offline. The new one passed first launch, guest capture, save, reload and reopen with the server shut down in all six languages. A separate online visit to Water also reopened the full reading offline. Unvisited readings still require connectivity.

| Keyless export | Before | After |
| --- | ---: | ---: |
| Whole web output with worker (bytes) | 21,868,957 | 18,762,002 |
| Files | 154 | 1,595 |
| Allocated bytes on the test filesystem | 22,233,088 | 21,385,216 |
| Files precached | 111 | 46 |
| Uncompressed precache (bytes) | 6,533,219 | 7,257,287 |
| Installation bodies including worker (Brotli, bytes) | 4,545,939 | 2,493,205 |
| Fresh Chromium Cache Storage (bytes) | 6,587,295 | 2,725,791 |

Splitting the readings into 1,440 files reduced transfer at the cost of more filesystem entries. Allocation depends on the filesystem. The new worker includes more startup code. It compresses scripts in Cache Storage when the browser supports streaming compression and decompression. Other browsers keep plain scripts. A separate disk-backed Chromium profile went from 6,649,344 to 2,752,256 bytes after activation. After a downgrade and second upgrade it returned to the same size. The check caps initial transfer at 2.8 MB and Chromium Cache Storage at 5 MB.

In a six-run pilot with the same 46 files, keeping raw scripts under their hashed URLs used 20.91 MB of Chromium cache. Compression with versioned keys used 2.73 MB but the median first offline open took 200 ms versus 150 ms. By the third open it was 118 versus 116 ms. Cache sizes exclude the worker registration and subsequently visited assets.

## Cache and background work

- The native atlas and English readings were replayed against a local HTTP server using the generated public content, Brotli quality 5 and 11 paired repeats. Two requests still ran. With a matching ETag and 304 responses their bodies fell from 311,543 bytes to zero. On a server without validators there was no byte saving. In both cases the two unchanged JSON files (about 1.49 MB combined) were no longer rewritten. Headers and first downloads still cost bytes. A separate Android Hermes probe used the Expo file APIs with simulated responses.
- Active native analysis can now wake on a private completion hint, then asks the status API for the result. A loopback test exercised the real client and channel teardown. A separate virtual-clock comparison used 600 completions, 100 ms apart up to 60 s, with a connection after 350 ms and 40 ms status reads. Status calls fell from 3,872 to 3,384. Median completion-to-detection delay fell from 5,760 to 40 ms in this model. Disconnected polling matched the previous schedule. This measures neither model generation time nor net network traffic, which also includes a connection, heartbeats and messages.
- Keeping the real subscription client in non-mock Dreamer adds 138,570 Android and 130,001 iOS bytes in isolated Hermes exports, about 60 KB each after compression. The mock releases below exclude that SDK. A test of experimental Metro tree shaking saved a few more percent at more than double the build time, so it stayed off for those measurements.

## Dreamer release JavaScript

The [iOS Release configuration](../../plugins/withDreamerIosSizeOptimization.js) now enables Metro graph optimization, tree shaking and minification before Hermes compilation. Clean bundles take longer to build. Both native Dreamer releases also share identical Supabase helpers, import the SVG elements used by the app directly and compress the five deferred translation catalogues. English remains available synchronously. The [round-trip tests](../compact-native-locales.test.ts) compare every decoded value with its source. Real releases omit the remaining mock-only modules when the QA panels are disabled.

The reference for this separate comparison is `2b87f72f4`. Both runs used the production profile with the real subscription client, Expo `export:embed` for iOS with `--dev false` and Hermes `-O -output-source-map`. The reference used `--minify false`. To reproduce the optimized pass outside Xcode, set `EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH=1`, `EXPO_UNSTABLE_TREE_SHAKING=1` and use `--minify true`. Measure only the resulting Hermes file with source maps kept separately.

| iOS main.jsbundle (bytes) | Reference | Graph and minification | All changes |
| --- | ---: | ---: | ---: |
| Hermes | 9,961,448 | 9,468,692 | 8,926,768 |
| Raw DEFLATE (zlib 1.2.12, level 6) | 4,243,577 | 4,070,658 | 3,973,589 |

Compression estimates the bundle's contribution to the archive. Apple processes each build separately.

## Cold launch and Android storage

An isolated Pixel 9 emulator (API 37) ran three local arm64 Release APKs with the same mock profile and startup tracing. The [Android harness](../measure-android-performance.js) measured one forced cold launch at a time with 1,400 ms settling. The series rotated through all six build orders twice after one warm-up per APK. A separate earlier attempt hit an Android launch timeout under host contention. The series below restarted on a fresh emulator and waited for less than 55% host CPU use before each command.

Each column reports the median of 12 valid launches. Android's activity start and the app's root-to-interactive marker cover different intervals. Process CPU is the sum of user and system ticks through the measurement and settling interval. Proportional set size (PSS) is the memory snapshot after settling.

| Metric | Baseline | Candidate | Compression experiment |
| --- | ---: | ---: | ---: |
| Android activity start (ms) | 328.5 | 333.5 | 357 |
| JS root to interactive (ms) | 294.1 | 230.3 | 283.1 |
| Process CPU (ms) | 1,140 | 1,080 | 1,125 |
| Total PSS (KiB) | 160,697 | 160,811 | 165,635 |
| Native heap (KiB) | 60,302 | 60,338 | 69,576 |
| Janky frames (%) | 11.89 | 12.45 | 11.30 |
| APK bytes | 59,473,431 | 59,496,515 | 54,030,463 |

For the standard builds, interaction was faster in 7 of 12 pairs and process CPU was lower in 8. The paired differences are noisy and compatible with no change. Memory stayed roughly flat. Compressing the same candidate Hermes bundle increased PSS in every pair and delayed interaction in 10 of 12, so the flag stays off. APK bytes describe these local test archives only.

## Regression checks

The journal store and adapter tests exercise rollback, independent account scopes, duplicate identities, stable ordering and record counts. Identity, merge and queue tests cap the work required for a growing history. Browser export and component tests check the font encodings, full reading content, unchanged filter renders, image selection and request boundaries. The two new TesterArmy cases cover returning to a filtered journal after a resize and reaching the delayed scene artwork with a keyboard.

To check the saved measurements, capture the journal script's JSON stdout and use the keyless guest run above. The [budget check](./check-budgets.mjs) accepts any number of those reports.

```sh
mkdir -p test-results/web-fluidity
mise exec -- node --expose-gc scripts/perf/measure-journal.mjs 5000 31 > test-results/web-fluidity/journal.json
mise exec -- node scripts/perf/check-budgets.mjs test-results/web-fluidity/{journal,guest}.json
```

The check enforces two changed rows per capture or favorite, no writes for an unchanged restart and bounded partial transfers. Web limits allow about 10–15% growth over this guest export and apply to every recorded visit. Use the same profile and viewport. Keyed builds include additional code. Review timings as paired samples under similar load and report regressions alongside the gains.
