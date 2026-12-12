# Site tooling package: first isolation step

The [standalone site install](../../../apps/site/README.md) keeps generators
independent of Expo. Relying on Metro for image-size would couple site builds
to mobile dependency changes. [Lockfile tests](../../../scripts/architecture-contract.test.mjs)
compare the direct site dependencies under both installs. Native package
extraction still needs its own autolinking and device qualification.

## Acceptance evidence

Validated on macOS with Node 24.19.0 against base `e09e99f9b`:

- Standalone `npm ci` installed 17 packages; build and check passed with no root
  `node_modules`. The 65 dependency entries in its lockfile preserve root versions
  and integrity values, including nested resolutions.
- A fresh root installation installed 1,836 packages. Root build/check passed
  with no `apps/site/node_modules`, exercising the compatibility path.
- Six focused Jest suites passed (36 tests): image generators, cache and renderer.
- Independent code review passed with no actionable findings.
- Both builds produced 3,900 public files. The Lenis/Motion chunks have identical
  bytes but different hashed names because their resolution paths differ. After
  normalizing those names and the resulting asset version, all files match,
  including the sitemap. This is content parity, not strict byte parity of HTML
  containing cache URLs. `version.txt` contains the corresponding asset version.
- Image cache changes affect input signatures only; image bytes and output
  inventory are unchanged. Generated experience chunks remain tracked source
  inputs under `docs-src/static/`; ignored `docs/` is not committed.

Provider installation savings and Linux validation remain outside this local
evidence. No provider configuration was changed.
