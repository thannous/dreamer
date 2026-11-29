# App identity matrix

The names, bundle ids, Android package names, URL schemes, hosts, EAS projects, OTA and store bindings
of Dreamer, Lucid and Meditation for each environment (production, QA, development), with the frozen
production values.
Only the tests in [`tests/identity/`](../../tests/identity/) read it: they check `app.config.ts` and
`scripts/build-android-release-local.js` against it. No app code or build step imports it.
