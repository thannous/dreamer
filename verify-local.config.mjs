// Keep this module standalone. The verifier loads it outside the checkout.
//
//   npm run verify:pr       before every push: the former pre-push `verify:fast`, split
//                           into checks, plus the surfaces the PR changed.
//                           App diffs also run the local web smoke journeys and
//                           the named parcours (`--changed-since` the merge base
//                           with origin/master, or with `--base <parent>` for a
//                           stacked PR verified ahead of time: never its proof).
//                           No GitHub Actions minutes, and no model call unless
//                           OPENAI_API_KEY is set. A docs-only diff skips both.
//                           A touched zone without the pinned Node, the e2e
//                           install or Chromium leaves the proof incomplete.
//   npm run verify:release  before an app publish: the PR checks, run again,
//                           plus the full local validation of
//                           doc_web_interne/docs/circleci-migration.md
//                           (`release --target app`). The web app and mobile
//                           releases need it.
//   npm run verify:release:site
//                           before a noctalia.app publish: the same shared
//                           checks plus the `site` target (the TesterArmy site
//                           campaign) instead of the `app` one (the web app
//                           build, its native backend journey and the
//                           TesterArmy app campaigns). Both on one commit
//                           cover both targets.
//
// A check without `when` runs on every PR unless a run with identical inputs
// already passed in this clone; only node-runtime, repository-hygiene, boundaries,
// source-contracts, migration-grants and test-collection are in that case. A release reuses nothing. A `when` check runs only
// when the commit changes those paths since origin/master. Only the app checks
// marked siteWhen retain this scope for site-only releases. Security, platform,
// shared contracts, full Jest and the complete site run on the delivered SHA.

import { availableParallelism } from 'node:os';

// Markdown and planning documents feed no compiler and no linter.
const DOCS = ['**/*.md', '**/*.mdx', 'doc_web_interne/**', 'marketing/**', 'specs/**'];

// Site-only sources and the TesterArmy journeys: tsc (no allowJs; tools/e2e is
// excluded from tsconfig.json) and the lint paths of package.json never read
// them, and no TypeScript file imports them. The site check and the TesterArmy
// typecheck cover them. docs-src/static/img and docs-src/static/data stay
// inputs (app components and TesterArmy journeys import them), like data/.
const SITE_ONLY = [
  'docs-src/static/scripts/**',
  'docs-src/static/js/**',
  'docs-src/static/css/**',
  'docs-src/templates/**',
  'docs-src/locales/**',
  'docs-src/experience/**',
  'docs-src/symbol-relief/**',
  'docs-src/vendor/**',
  'tools/e2e/tests/**',
];

// Agent, editor and repository-host settings: no compiler, linter or test reads
// them, so an edit to the MCP servers or a skill does not start the typechecks
// or the lint. scripts/verify-local-config.test.js keeps them out of both
// import graphs.
const AGENT_META = ['.mcp.json', 'skills-lock.json', '.vscode/', '.agents/', '.github/', 'tools/expo-agent/'];

// A scope that takes everything but these globs (see `when` in the engine).
const not = (globs) => globs.map((glob) => `!${glob}`);

// A check of the delivery tooling itself (engine, publish guards, runners).
// Its inputs are its files and every local module they import: the config test
// walks those imports and refuses a list that misses one. They bring the check
// into a PR, together with what its fingerprint also covers (the pinned Node,
// the packages, this file for its command) and, for a Jest run, the Jest
// settings. A PR that changes none of them skips it, as a clone that already
// passed it would reuse it, so a fresh clone does not re-test unchanged
// tooling. A release runs every check.
const TOOLING_ENVIRONMENT = ['.nvmrc', 'mise.toml', 'package.json', 'package-lock.json', 'verify-local.config.mjs'];
const JEST_SETTINGS = ['jest.config*.js', 'jest.setup.ts', 'babel.config.js'];
const scoped = (inputs, alsoWhen = []) => ({ inputs, when: [...new Set([...inputs, ...TOOLING_ENVIRONMENT, ...alsoWhen])] });

// What the two tsc programs (tsconfig.json, tsconfig.test.json) can read: the
// TypeScript sources their include patterns take, everything under tests/
// (tsconfig.test.json takes tests/**/*), the JSON their sources import, the
// tsconfigs, package.json and package-lock.json (the installed types), the
// route files the type generator lists, and the scripts of the command. No
// asset, document, site page or site data: a PR changing only those skips
// both typechecks. scripts/verify-local-config.test.js lists both programs and
// checks that every tracked file they read is in this scope.
const TYPESCRIPT = [
  '**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts', '**/*.json', 'tests/', 'app/',
  'scripts/generate-shared-route-types.cjs', 'scripts/lib/replace-file.cjs', 'scripts/verify-cache.mjs',
  // tsconfig.json excludes the Edge tree, but app and test imports reach these files.
  '!apps/', 'apps/dreamer/', 'apps/lucid/', '!tools/e2e/', '!outputs/', '!supabase/functions/',
  'supabase/functions/api/lib/fullMoon.ts', 'supabase/functions/api/lib/aiLanguage.ts',
  'supabase/functions/api/lib/selfHarmSupport.ts', 'supabase/functions/api/lib/revenuecatSubscriber.ts',
  // Site and repository data no source imports.
  '!docs-src/**/*.json', 'docs-src/static/data/curation-pages.json', '!data/**/*.json', 'data/app/',
  ...not(AGENT_META),
  ...not(DOCS),
];

// What `lint` can read: the files of its targets and everything they import,
// assets included (import/no-unresolved checks that they exist), the ESLint,
// TypeScript and Babel settings, the packages, and what brand:check compares.
// No linted file imports a document, a site-only source, a migration or a CI
// or EAS workflow: scripts/verify-local-config.test.js checks it on the
// import graph scripts/check-lint-warnings.js reads.
// The navigation renderer and its tests import the same labels as the reader.
const REVERIE_COPY = 'docs-src/experience/reverie-copy.json';
const LINT = ['**', ...not(DOCS), ...not(SITE_ONLY), REVERIE_COPY, ...not(AGENT_META), '!supabase/migrations/', '!.circleci/', '!.eas/'];

// What `lint-scripts` (expo lint scripts) can read: scripts/, the files
// outside it that scripts import (and those they re-export), and the ESLint
// settings and packages. The same test checks the import graph against this
// list; that graph keys app.json and app/index.tsx alike, hence the latter.
const LINT_SCRIPTS = [
  // Product modules imported by the source contracts.
  'apps/dreamer/core/speech/capability.ts', 'apps/dreamer/features/badges/catalog.ts',
  'apps/dreamer/features/quota/limits.ts', 'apps/lucid/core/lib/audio.ts',
  'apps/meditation/eas.json', 'apps/meditation/lib/env.ts',
  'data/app/dream-guides.json', 'data/app/dream-symbols.json', 'data/app/dream-symbols-extended.json',
  'data/symbol-lots/lot-260/images.json', 'data/symbol-lots/lot-260/artwork.json',
  'data/practicalDreamGuides.ts', 'shared/i18n/language.ts',
  'shared/i18n/unpackLocale.ts', 'shared/i18n/locales/en.ts', 'assets/mobile/quality.json',
  'supabase/functions/api/lib/aiLanguage.ts', 'supabase/functions/api/lib/aiRequestPolicy.ts',
  'supabase/functions/api/lib/constants.ts', 'supabase/functions/api/lib/prompts.ts',

  'scripts/', 'eslint.config.js', 'package.json', 'package-lock.json', 'tsconfig.json', 'babel.config.js', 'jest.config.js',
  'vercel.json', 'workbox-config.js',
  'app.config.ts', 'app.json', 'eas.json', 'apps/meditation/app.json', 'apps/meditation/app/index.tsx', 'apps/site/dependencies.js',
  'apps/dreamer/features/journal/DreamsContext.tsx', 'shared/design/ThemeContext.tsx', 'apps/dreamer/core/types.ts', 'apps/dreamer/features/journal/sync/contracts.ts',
  'apps/dreamer/features/journal/remote/supabaseDreamService.ts', 'data/site-manifest.json',
  'supabase/db-contract.manifest.json',
  'docs-src/config/blog-covers.json', 'docs-src/config/symbol-image-assets.json', 'docs-src/static/data/dream-symbols-extended.json',
  'docs-src/config/symbol-atlas-six-assets.json', 'docs-src/config/symbol-atlas-pilots.json',
  'docs-src/config/symbol-scene-readings.json', REVERIE_COPY,
  'docs-src/config/cloudflare-pages.json', 'docs-src/config/site-media.json', 'plugins/', 'tools/e2e/qualification.mjs', 'tools/e2e/native-release.mjs', 'tools/e2e/persona-models.mjs', 'tools/e2e/web-ports.mjs',
];

// What `react-compiler` can read: the app sources, the settings and packages of
// the compiler, and its own files.
const REACT_COMPILER = [
  'app/', 'apps/dreamer/', 'apps/lucid/', 'shared/', ...not(DOCS), 'babel.config.js', 'package.json', 'package-lock.json',
  'scripts/check-react-compiler.cjs', 'scripts/check-react-compiler.test.cjs', 'scripts/react-compiler-baseline.json',
  'scripts/compact-native-locales.js', 'scripts/native-svg-imports.js',
];

// What jest-changed can select tests from: a module or a snapshot under a
// root of one of the Jest projects (Jest leaves out a changed file outside
// its haste map), and the Jest and Babel settings and the packages, whose
// breakage fails the run before any test. The same test checks the roots and
// extensions against jest.config.js.
const JEST_ROOTS = ['app', 'apps/dreamer', 'apps/lucid', 'shared', 'tests', 'scripts'];
const JEST_EXTENSIONS = ['js', 'mjs', 'cjs', 'jsx', 'ts', 'mts', 'cts', 'tsx', 'json', 'node', 'snap'];
const JEST = [
  ...JEST_ROOTS.flatMap((root) => JEST_EXTENSIONS.map((extension) => `${root}/**/*.${extension}`)),
  'jest.config*.js', 'jest.setup.ts', 'babel.config.js', 'package.json', 'package-lock.json',
  // Like the lockfile, a patch changes the installed packages: every test runs (scripts/run-jest-changed.js).
  'patches/**',
];

// What `docs:build` and `docs:check` read: every tracked file they opened,
// traced with strace on master 3cd790554, plus the scripts their require graph
// reaches on other paths (scripts/verify-local-config.test.js keeps the list
// covering that graph). A PR that changes none of them skips the site check,
// and a later push that leaves them as they were reuses its pass. A release
// rebuilds the site whatever changed.
const SITE_SCRIPTS = [
  'build-content-manifest', 'build-experience', 'build-guides-pages', 'build-site-manifest', 'build-symbol-relief',
  'check-article-date-contract', 'check-content-hub-contract', 'check-content-release-gates',
  'check-docs-deploy-surface', 'check-docs-links', 'check-docs-shell', 'check-image-seo-contract',
  'check-intent-ownership', 'check-public-url-stability', 'check-public-url-stability.test',
  'check-symbol-illustration-parity', 'check-symbol-image-contract', 'check-web-performance-contract',
  'docs-build', 'docs-check', 'generate-blog-responsive-images', 'generate-image-seo-assets',
  'generate-sitemap-v2', 'generate-symbol-avif-images', 'generate-symbol-hero-posters',
  'generate-symbol-responsive-images', 'optimize-homepage-hero', 'sync-app-symbol-dictionary',
  'validate-i18n-seo',
].map((name) => `scripts/${name}.js`);
const SITE_LIBS = [
  'ahrefs-analytics', 'alternatives-table', 'article-date-contract', 'atlas-motion', 'blog-covers', 'blog-title-lookup', 'build-reverie',
  'canonical-organization', 'content-hub-registry', 'docs-check-helpers', 'docs-deploy-staging', 'docs-link-targets',
  'docs-renderer', 'docs-seo-utils', 'docs-site-config', 'docs-source-utils', 'docs-view-transitions',
  'educational-diagram-v2', 'experience-tier', 'generated-page-writer', 'guide-dictionary-model', 'hero-first',
  'image-build-cache', 'image-seo-assets', 'landing-stylesheet', 'lucide-inline',
  'minify-static-stylesheets', 'next-page', 'page-illustrations', 'pages-redirect-contract', 'site-manifest',
  'site-media', 'site-release', 'symbol-image-assets', 'symbol-locales', 'symbol-matter', 'symbol-relief',
].map((name) => `scripts/lib/${name}.js`);
const SITE = [
  'assets/images/icon-transparent.webp',
  'assets/images/dreamer/journal-v1.webp',
  'assets/images/dreamer/observatory-v1.webp',
  'assets/images/onboarding-reverie-background.webp',
  'assets/images/dreamer/dream-sky-orbit.webp',
  'assets/images/journal-paper.webp',
  'assets/fonts/Lora_400Regular_Italic.ttf',
  'assets/fonts/OFL-Lora.txt',
  'assets/fonts/OFL-Outfit.txt',
  'assets/fonts/OFL-Fraunces.txt',
  'assets/images/dreamer/sleep-v1.webp',
  'assets/images/dreamer/ritual-v1.webp',
  'assets/images/dreamer/discover/guides-v2.webp',
  'docs-src/',
  'data/',
  ...SITE_SCRIPTS,
  ...SITE_LIBS,
  'scripts/lib/docs-components/',
  // docs:check scans the archived one-shot SEO scripts.
  'scripts/archive/seo-one-shots/',
  // The plan facts the pages state, and the site's own dependency manifest.
  'apps/dreamer/features/quota/limits.ts',
  'apps/site/dependencies.js',
  'apps/site/package.json',
  'package.json',
  'package-lock.json',
  '.npmrc',
  '.nvmrc',
];
// The test that keeps SITE covering the site's require graph, and what it reads.
const SITE_SCOPE_TEST = 'scopes the site check to every script the site build and check load';
const SITE_SCOPE_TEST_READS = ['scripts/verify-local-config.test.js', 'verify-local.config.mjs', 'scripts/verify-local.mjs', 'jest.config.js'];
// The collection guard has its own mandatory check. Use complementary
// patterns so both run together without listing every runner twice.
const TEST_COLLECTION_TEST = 'test collection collects every test file in a check, save the listed exceptions';
const CONFIG_TESTS = 'npm run test:file -- scripts/verify-local-config.test.js';

// apps/meditation and the shared files it builds and runs with.
const MEDITATION = [
  'apps/meditation/',
  '.nvmrc',
  'release/mobile-versions.json',
  'scripts/mobile-release.js',
  'scripts/lib/mobile-publication.cjs',
  'scripts/android-device-lock.js',
  'scripts/check-monorepo-boundaries*.js',
  'scripts/check-brand-tokens.js',
  // apps/meditation/eslint.config.js loads its rules from here.
  'scripts/eslint-noctalia-rules.cjs',
  // Its guide and store texts: the checks below compile, lint and test code only.
  '!**/*.md', '!**/*.mdx',
];

// What `node scripts/mobile-release.js verify` reads: the pins of
// release/mobile-versions.json against the app manifests and EAS profiles.
const MOBILE_VERSIONS = [
  'release/',
  'scripts/mobile-release.js',
  'scripts/lib/mobile-publication.cjs',
  'app.json',
  'package.json',
  'package-lock.json',
  'eas.json',
  'apps/meditation/app.json',
  'apps/meditation/package.json',
  'apps/meditation/package-lock.json',
  'apps/meditation/eas.json',
];

// What the atlas tooling tests load: the tools and every local module they import (the config
// test walks those imports), and the catalogue and atlas configuration they copy from the checkout.
const ATLAS_TOOLS = [
  'scripts/test-atlas-tools.mjs', 'scripts/atlas-pack-cases.mjs', 'scripts/atlas-workflow-cases.mjs', 'scripts/atlas-tools-fixtures.mjs',
  'scripts/atlas-pack.mjs', 'scripts/atlas-handoff.mjs', 'scripts/atlas-qualification-receipt.mjs',
  'scripts/atlas-review-gallery.mjs', 'scripts/symbol-rollout-report.mjs', 'scripts/atlas-pack.example.json', 'scripts/atlas-review-pages.example.json',
  // Reached through the imports of the files above.
  'scripts/lib/atlas-pack-contract.mjs', 'scripts/lib/atlas-paths.mjs', 'scripts/lib/symbol-locales.js', 'apps/site/dependencies.js',
  'tools/e2e/qualification.mjs', 'tools/e2e/persona-models.mjs', 'tools/e2e/persona-contract.mjs', 'tools/e2e/web-ports.mjs',
  'scripts/test-auth-setup.mjs', 'scripts/test-supabase-guard.mjs', 'scripts/test-seed-users.mjs', 'scripts/test-supabase-targets.json',
  'tools/e2e/package.json', 'apps/site/package.json', 'apps/site/package-lock.json',
  // Read as data.
  'data/', 'docs-src/',
];

// Deno runtime sources; the Edge tests also read supabase/migrations.
const EDGE = ['supabase/functions/', 'supabase/migrations/', 'mise.toml', 'tools/dev-local/'];
// What edge-functions reads beyond EDGE: the target guard tools/dev-local
// imports, and the pinned Deno version.
const EDGE_READS = [...EDGE, 'scripts/lib/backend-e2e-local.cjs'];

// The EAS workflow contracts. These suites read .eas/workflows and eas.json as
// files, so Jest's related-test selection (jest-changed) never picks them when
// only a workflow changes.
// The release gate also loads the TesterArmy evidence engine
// (tools/e2e/qualification.mjs verifyEvidenceFiles and compareSnapshots).
const EAS_WORKFLOWS = [
  '.eas/workflows/',
  'eas.json',
  'scripts/check-android-release-ref.js',
  'scripts/check-android-release-gates.js',
  'tools/e2e/qualification.mjs', 'tools/e2e/package.json',
];
const EAS_WORKFLOW_CONTRACTS = [
  'npm run test:file --',
  'scripts/android-release-smoke-workflow.test.js',
  'scripts/check-android-release-ref.test.js',
  'scripts/check-android-release-gates.test.js',
].join(' ');
// What those suites read beyond EAS_WORKFLOWS: the scripts the guards
// require (and the suites themselves), the persona pins qualification.mjs
// imports, and Jest.
const EAS_WORKFLOW_READS = [
  ...EAS_WORKFLOWS, 'scripts/', 'tools/e2e/persona-models.mjs', 'tools/e2e/web-ports.mjs',
  'jest.config*.js', 'babel.config.js', 'package.json', 'package-lock.json',
  // The Android smoke workflow test reads the release identity (version, runtimeVersion policy).
  'app.json',
];

// What ci-contracts reads: the one CircleCI job (the opt-in install benchmark)
// and its test, the root package.json (the benchmark's canonical command), the
// e2e install manifests and tools, and the switches that keep a push from
// publishing (Vercel Git deployments off, its ignored-build step, .github/),
// and .nvmrc, the Node the benchmark job must install.
const CI_CONTRACT_READS = [
  '.circleci/', 'package.json', '.nvmrc',
  'vercel.json', 'scripts/vercel-ignore-build.mjs', 'scripts/deploy-switches.test.mjs', '.github/',
  'tools/e2e/package.json', 'tools/e2e/package-lock.json', 'tools/e2e/compat/',
  'tools/e2e/benchmark-setup.mjs', 'tools/e2e/benchmark-setup.test.mjs',
  'tools/e2e/install-browsers.mjs', 'tools/e2e/install-browsers.test.mjs',
];
const CI_CONTRACTS = 'node --test .circleci/tests/benchmark.test.mjs tools/e2e/benchmark-setup.test.mjs tools/e2e/install-browsers.test.mjs scripts/deploy-switches.test.mjs';

// Keep the independent Git, CLI and cross-target guards in separate processes.
// The files are balanced by measured duration, with their own scratch repositories.
const PUBLISH_GUARD_TESTS = [
  'scripts/test-publish-proof-git.mjs',
  'scripts/test-publish-proof-cli.mjs',
  'scripts/test-publish-proof-targets.mjs',
];

// Former CI edge-contracts and edge-functions (PGlite), now local only.
// These tests read migrations and routes as files, so Jest's related-test
// selection (jest-changed) never picks them.
const DB_CONTRACTS = [
  'npm run test:file --',
  'scripts/check-db-contract.test.js',
  'scripts/dream-images-auth-user-policy-migration.test.js',
  'scripts/guest-chat-route-contract.test.js',
  'scripts/guest-qa-passport-migration.test.js',
  'scripts/interpretation-entitlement-migration.test.js',
  'scripts/product-analytics-migration.test.js',
  'scripts/product-analytics-schema-parity.test.js',
  '&& npm run test:analysis-authorization:db',
  '&& npm run test:analysis-admission:db',
  '&& node scripts/verify-guest-qa-passports.mjs',
  '&& node --test scripts/ai-daily-budget-migration.test.cjs scripts/dream-sync-limits-migration.test.cjs scripts/ios-app-attest-migration.test.cjs scripts/apple-token-privacy-migration.test.cjs',
  // The product-scoped RPC guards and the journal import grants of the TI560 migrations.
  '&& node --test scripts/ti560/sql-guards.test.cjs scripts/ti560/import-contract.test.cjs',
].join(' ');

// What db-contracts reads: the migrations, the database contract manifest and
// the API sources its tests compare with them (supabase/), the tests and the
// scripts they load (scripts/; the site configuration one of them loads reads
// docs-src/config and docs-src/locales), the two app files the tests read,
// Jest (its Expo project reads tsconfig.json) and the packages (PGlite).
// scripts/verify-local-config.test.js runs the tests with every file they read
// recorded and checks them against this list.
const DB = [
  'supabase/', 'scripts/', 'apps/dreamer/features/quota/limits.ts', 'shared/analytics/productAnalytics.ts',
  'docs-src/config/', 'docs-src/locales/', 'jest.config*.js', 'babel.config.js', 'tsconfig.json',
  'package.json', 'package-lock.json', '.npmrc',
];

// Job meditation-quality. The engine links apps/meditation/node_modules from the
// main checkout; when the verified lockfile differs, the copy installs its own.
const MEDITATION_CHECKS = [
  'node scripts/check-monorepo-boundaries.js --meditation',
  'cd apps/meditation',
  '{ cmp -s package-lock.json "$VERIFY_LOCAL_ROOT/apps/meditation/package-lock.json"'
    + ' || { rm -rf node_modules && npm ci --prefer-offline --no-audit --no-fund; }; }',
  'EXPO_OFFLINE=1 npm run dependencies:check',
  'npm run typecheck',
  'npm run lint',
  'npm test -- --ci',
].join(' && ');
const MEDITATION_DEPS = {
  command: 'test -d apps/meditation/node_modules',
  hint: 'install Meditation in the main checkout first: (cd apps/meditation && npm ci)',
};

// Job edge-functions (lint runs in `lint`, PGlite in db-contracts).
// The image worker owns regression tests outside api/; checking its entrypoint
// alone does not execute its privacy, ownership and retry protections.
const EDGE_CHECKS = [
  'cd supabase/functions',
  'deno check --frozen api/index.ts analysis-job-worker/index.ts image-job-worker/index.ts revenuecat-webhook/index.ts capture-recall/index.ts illustration-hd/index.ts',
  'deno test --frozen --allow-env --allow-net=deno.land --allow-read=../migrations api revenuecat-webhook image-job-worker analysis-job-worker',
  // The local development backend imports these routes; its guards and fixed answers are tested with them.
  'cd ../..',
  'deno check --no-config tools/dev-local/api-server.ts',
  'deno test --no-config --allow-read --allow-env=GUEST_SESSION_SECRET tools/dev-local',
].join(' && ');
// installHere: what these probes look for is an install any development
// machine can do. A failing probe means "install it", so --external is refused
// for these checks: a line of text must not stand in for a browser campaign.
// Only e2e-backend, bound to the operating system, can still come from elsewhere.
const DENO = {
  command: 'deno --version',
  installHere: true,
  hint: 'install Deno 2.9.8 on this machine (`mise install`) and run the check here; until then the proof is incomplete: do not push, report it as a blocker',
};

const TESTERARMY = {
  command: 'test -d tools/e2e/node_modules/@e2e-dev/web',
  installHere: true,
  hint: 'install the browser tooling in the main checkout (`npm run test:testerarmy:setup && npm run test:testerarmy:browsers`) and run the check here; until then the proof is incomplete: do not push, report it as a blocker',
};

// Unit tests and snapshots under the app folders: no bundle loads them and
// jest-changed runs them (isUnitTestPath in tools/e2e/zones.mjs).
const UNIT_TESTS = ['!**/__tests__/', '!**/*.test.*', '!**/*.snap'];

// A Markdown file under an app folder (a README, Meditation's AGENTS.md): no
// bundle loads it (metro.config.js assetExts has no md), so it starts no web
// journey (isDocumentPath in tools/e2e/zones.mjs). Last in a scope: a negation
// takes back what the globs before it took.
const APP_DOCUMENTS = ['!**/*.md', '!**/*.mdx'];

// Only the site's release shards. On the Mac mini eight competing renderers
// delayed scene taps. Keep the runner's default for CI, explicit budgets
// and other hosts, including small machines with fewer than eight cores.
export function siteShardEnv(host, cores, env) {
  if (host !== 'darwin' || cores < 8 || env.E2E_WORKERS !== undefined
      || !['', '0', 'false'].includes(env.CI ?? '')) return {};
  return { E2E_WORKERS: '4' };
}

// The verifier also uses this config from outside the checkout.
export const SMOKE_STACK = Object.freeze([
  '.nvmrc', 'package.json', 'package-lock.json', 'patches/', 'app.json', 'app.config.ts', 'metro.config.js', 'babel.config.js',
  '.env.mock', 'scripts/expo-safe-runner.js', 'global.css',
  // The mock web app's dataset switch, fixtures and demo art, moved out of mock-data/ (their unit test stays out).
  'apps/dreamer/core/mock-data/assets/', 'apps/dreamer/core/mock-data/assets.ts', 'apps/dreamer/core/mock-data/generators.ts',
  'apps/dreamer/core/mock-data/predefinedDreams.ts', 'apps/dreamer/core/mock-data/showcaseDreams.ts',
  'apps/dreamer/core/mock-data/worstCaseDreams.ts',
  'apps/dreamer/core/mock-data/mockDataset.ts',
  'tools/e2e/package.json', 'tools/e2e/package-lock.json', 'tools/e2e/compat/', 'tools/e2e/e2e.config.ts', 'tools/e2e/run.mjs', 'tools/e2e/native-driver.mjs',
  'tools/e2e/qualification.mjs', 'tools/e2e/web-ports.mjs', 'tools/e2e/web-engine.ts', 'tools/e2e/preload-web-matchers.mjs',
  'tools/e2e/journey-passes.mjs', 'tools/e2e/managed-app.ts',
  'tools/e2e/traced-parity-test.ts', 'tools/e2e/web-journeys.ts', 'tools/e2e/web-parity-fixtures.ts', 'tools/e2e/web-fixtures.ts',
]);

// Dreamer paths that run the tagged smoke journeys. Lucid, Meditation and docs
// stay out: Lucid and Meditation have their own parcours zones.
export const SMOKE_WHEN = [
  'app/', 'shared/', 'apps/dreamer/', ...UNIT_TESTS,
  // A changed Dreamer journey: its smoke-tagged tests run only in this check.
  'tools/e2e/tests/dreamer*.web.e2e.ts',
  ...SMOKE_STACK,
  ...APP_DOCUMENTS,
];

// App paths plus the gate itself. A docs-only diff matches none of these, so
// verify:pr skips the check. The command still no-ops when the diff has no
// named zone (see tools/e2e/pr-gate.mjs).
export const PARCOURS_WHEN = [
  'app/', 'shared/', 'apps/dreamer/', 'apps/lucid/', 'apps/meditation/',
  ...UNIT_TESTS,
  'tools/e2e/zones.mjs', 'tools/e2e/zones.d.mts', 'tools/e2e/zone-filter.ts', 'tools/e2e/zone-filter.test.mjs',
  'tools/e2e/test-ids.test.mjs',
  'tools/e2e/decision-verdict.mjs', 'tools/e2e/decision-verdict.d.mts', 'tools/e2e/decision-verdict.test.mjs',
  'tools/e2e/pr-gate.mjs', 'tools/e2e/pr-gate.test.mjs', 'tools/e2e/e2e.config.ts', 'tools/e2e/e2e.bugbash.config.ts',
  'tools/e2e/journey-passes.mjs', 'tools/e2e/journey-passes.d.mts', 'tools/e2e/journey-passes.test.mjs',
  'tools/e2e/run.mjs', 'tools/e2e/persona-models.mjs', 'tools/e2e/persona-models.d.mts',
  'tools/e2e/dreamer-personas.ts', 'tools/e2e/companion-personas.ts',
  'tools/e2e/bugbash-prerelease.mjs', 'tools/e2e/bugbash-prerelease.test.mjs', 'tools/e2e/web-parity-fixtures.ts',
  // Shared steps of web journeys (SHARED_JOURNEY_STEPS in zones.mjs): a change runs their importers.
  'tools/e2e/web-journeys.ts', 'tools/e2e/traced-parity-test.ts', 'tools/e2e/onboarding-fixtures.ts',
  // Every web journey of the three campaigns: a changed journey runs (pr-gate.mjs changedJourneyProduct).
  'tools/e2e/tests/dreamer*.web.e2e.ts', 'tools/e2e/tests/lucid.*web.e2e.ts', 'tools/e2e/tests/meditation.web.e2e.ts',
  'tools/e2e/tests/bugbash/', 'verify-local.config.mjs',
  // The installed packages: an update runs every web journey (DEPENDENCIES in zones.mjs).
  'package-lock.json', 'patches/', 'tools/e2e/package-lock.json',
  // The one server file the web app loads (zone reflexion).
  'supabase/functions/api/lib/selfHarmSupport.ts',
  ...APP_DOCUMENTS,
];

// What the two web gates read: everything but documents and the local
// development backend, which no web journey starts. They pick their journeys
// from the diff against the merge base, hence perBase: a docs-only follow-up
// commit on a base with the same tree (the same base, or the squash of a stack
// parent verified with `verify:pr --base`) reuses their pass.
const E2E_GATE_READS = ['**', ...not(DOCS), '!tools/dev-local/'];
// The selector tests and the journeys it selects use the same diff and mode.
// Only the presence of the decision-model key enters a fingerprint.
const PARCOURS_SCOPE = {
  when: PARCOURS_WHEN, inputs: E2E_GATE_READS, perBase: true,
  env: { E2E_DECISION_FILTER: process.env.OPENAI_API_KEY?.trim() ? 'on' : 'off' },
};

// The full campaign and release gate share these four complete coverage contexts.
export const DREAMER_CAMPAIGN_CONTEXTS = [
  { locale: 'en-US', featureSheets: true, args: [] },
  { locale: 'fr-FR', featureSheets: true, args: ['--tag', 'locale-fr-FR'] },
  { locale: 'de-DE', featureSheets: true, args: ['--tag', 'locale-de-DE'] },
  { locale: 'en-US', featureSheets: false, args: ['--grep', 'feature sheets stay disabled when switched off'] },
];

// The four passes of tools/e2e/README.md that jointly qualify every Dreamer case.
const shellQuote = arg => `'${arg.replaceAll("'", "'\"'\"'")}'`;
const DREAMER_PASSES = DREAMER_CAMPAIGN_CONTEXTS.map(({ locale, featureSheets, args }) =>
  `EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED=${featureSheets} E2E_WEB_LOCALE=${locale} node tools/e2e/run.mjs dreamer web run${args.length ? ' ' + args.map(shellQuote).join(' ') : ''}`,
).join(' && ');

const cachedTypecheck = (name, script) => {
  const info = `.cache/tsc/${name}.tsbuildinfo`;
  return `node scripts/verify-cache.mjs ${info} -- npm run ${script} -- --incremental --tsBuildInfoFile ${info}`;
};

// sha256 of this repository's own copy of scripts/verify-local.mjs. The engine
// tests compare the file with it, so an engine edit is a deliberate change of
// this pin. No other repository is read or compared.
export const ENGINE_SHA256 =
  'ddc035500747c1d276d00d7654a929fd648101440c6e2a755be92dec96002cfd';

export default {
  mainBranch: 'master',
  commands: { pr: 'npm run verify:pr', release: 'npm run verify:release' },
  deps: {
    // Measured (Q10): linking the main checkout's node_modules takes under a
    // second; `npm ci` in the copy takes about 70 s and 1.8 GB.
    mode: 'link',
    lockfile: 'package-lock.json',
    install: 'npm ci --prefer-offline --no-audit --no-fund',
    copy: [],
  },
  setup: [],
  // https:// URL prefixes of the external CI runs --external may cite. None
  // here, so only owner-machine evidence counts.
  externalSources: [],
  // The engine keeps a failed copy when its own environment sets
  // VERIFY_LOCAL_KEEP_FAILED=1; a check never inherits it (the engine tests,
  // which expect their scratch copies removed, would fail).
  stripEnv: ['VERIFY_LOCAL_KEEP_FAILED'],
  // `verify:pr -- --base <parent>` (a stacked PR verified ahead of time) is
  // sound here: every check that uses a diff takes its base from VERIFY_LOCAL_MERGE_BASE
  // (tools/e2e/pr-gate.mjs, scripts/check-lint-warnings.js,
  // scripts/check-react-compiler.cjs, scripts/run-jest-changed.js). A new perBase check must do the same.
  stackedBase: true,
  // The scripts these checks run: changing them changes what a proof proves,
  // so proof-block flags them for the owner's review like this file.
  deliveryFiles: [
    // Owner-requested maintenance guards: changes to their policy require review.
    'scripts/check-repository-hygiene.cjs',
    'scripts/check-repository-hygiene.test.cjs',
    // The paths the guides and the build configuration name, and the exports of
    // the platform siblings: their lists of files and accepted differences.
    'scripts/check-named-paths.cjs',
    'scripts/check-named-paths.test.cjs',
    'scripts/check-platform-siblings.cjs',
    'scripts/check-platform-siblings.test.cjs',
    'scripts/check-lint-warnings.js',
    'scripts/check-lint-warnings.test.js',
    // Which new public tables may skip explicit grants: only the closed historical list.
    'scripts/check-migration-grants.cjs',
    'scripts/check-migration-grants.test.cjs',
    'scripts/lint-warnings-baseline.json',
    // Which functions React Compiler may leave out: only the listed ones.
    'scripts/check-react-compiler.cjs',
    'scripts/check-react-compiler.test.cjs',
    'scripts/react-compiler-baseline.json',
    'scripts/install-git-hooks.js',
    // The Node every check runs under.
    'scripts/check-node-runtime.mjs',
    'scripts/check-node-runtime.test.mjs',
    'scripts/run-jest-changed.js',
    'scripts/verified-jest-filter.cjs',
    // What a verify:pr run carries over from the previous one (tsc build info).
    'scripts/verify-cache.mjs',
    'scripts/verify-cache.test.js',
    // Meditation's Jest module resolution.
    'apps/meditation/tests/jestResolver.cjs',
    // The contract checkers and runners the checks call, and the tests of
    // this config and of the hook.
    'scripts/check-brand-tokens.js',
    'scripts/check-monorepo-boundaries*.js',
    'scripts/docs-check.js',
    'scripts/mobile-release.js',
    'scripts/lib/mobile-publication.cjs',
    'scripts/lib/mobile-publication.test.cjs',
    'scripts/architecture-contract.test.mjs',
    'scripts/spec-contracts.test.mjs',
    'scripts/verify-analysis-authorization.mjs',
    'scripts/run-backend-e2e.cjs',
    'scripts/lib/backend-e2e-local.cjs',
    'tools/e2e/run.mjs',
    'tools/e2e/duration-history.mjs',
    'scripts/verify-local-config.test.js',
    'scripts/dependency-security.test.mjs',
    'scripts/dependency-security-scope.test.mjs',
    'scripts/pre-push-hook.test.js',
    // The engine's own tests: the engine names its former single file, now
    // split by theme, beside their shared fixture and the runner that picks them.
    'scripts/test-verify-local*.mjs',
    'scripts/test-support/verify-fixture.mjs',
    'scripts/test-support/fixture-lock.mjs',
    'scripts/run-verify-tests.mjs',
    // The EAS workflows and their config: any edit needs the owner's review
    // (the release gate only catches honest mistakes).
    '.eas/workflows/**',
    'eas.json',
    // The release guards eas-workflow-contracts tests, and its suites.
    'scripts/check-android-release-ref.js',
    'scripts/check-android-release-gates.js',
    'tools/e2e/qualification.mjs',
    'scripts/android-release-smoke-workflow.test.js',
    'scripts/check-android-release-ref.test.js',
    'scripts/check-android-release-gates.test.js',
    // The noctalia.app production publish and its guard (site-publish-guard).
    'scripts/docs-deploy.js',
    'scripts/docs-deploy.test.ts',
    'scripts/lib/site-release.js',
    'scripts/check-docs-deploy-surface.js',
    'tools/e2e/site-pack-profile.ts',
    'tools/e2e/site-pack-reference.json',
    // The Cloudflare Pages project, production and preview branches docs-deploy.js reads.
    'docs-src/config/cloudflare-pages.json',
    'scripts/check-site-publish-proof.mjs',
    'scripts/test-check-site-publish-proof.mjs',
    'scripts/test-support/site-publish-fixture.mjs',
    ...PUBLISH_GUARD_TESTS,
    // The Vercel web app production publish (web:deploy:prod), same guard.
    'scripts/web-deploy.js',
    'scripts/web-deploy.test.ts',
    // The Supabase server production publish (scripts/server-deploy.js), same guard.
    'scripts/server-deploy.js',
    'scripts/server-deploy.test.ts',
    // The Vercel project config the CLI deploy reads, and its ignored-build step.
    'vercel.json',
    'scripts/vercel-ignore-build.mjs',
    // The shared test-login guard (test-supabase-guard): production refused,
    // test projects allowlisted, fail closed.
    'scripts/test-supabase-guard.mjs',
    'scripts/test-test-supabase-guard.mjs',
    'scripts/test-supabase-targets.json',
    '.env.test.example',
    // The seed, the API login and the guarded Expo start that use it.
    'scripts/test-seed-users.mjs',
    'scripts/test-auth-setup.mjs',
    'scripts/start-branch-e2e.mjs',
    'scripts/test-test-seed-auth.mjs',
    // The Expo runner re-checks a guarded branch run (marker from start-branch-e2e).
    'scripts/expo-safe-runner.js',
    'scripts/expo-safe-runner.test.js',
    'tools/e2e/e2e.config.ts',
    'tools/e2e/e2e.bugbash.config.ts',
    'tools/e2e/zones.mjs',
    'tools/e2e/zone-filter.ts',
    'tools/e2e/pr-gate.mjs',
    // Which journeys a gate run leaves out because they already passed on the same inputs.
    'tools/e2e/journey-passes.mjs',
    'tools/e2e/journey-passes.test.mjs',
    'tools/e2e/persona-models.mjs',
    'tools/e2e/bugbash-prerelease.mjs',
    // The suites ci-contracts runs.
    '.circleci/tests/benchmark.test.mjs',
    'scripts/deploy-switches.test.mjs',
  ],
  checks: [
    // ---- verify:pr, reused by verify:release when the inputs are identical.
    // First in this run. The engine can run this exact preflight while a
    // different run holds the machine lock. Keep it read-only and dependency
    // free. A different command uses normal scheduling.
    {
      name: 'node-runtime',
      command: 'node scripts/check-node-runtime.mjs && node --test scripts/check-node-runtime.test.mjs',
      // Its test also compares every other place that names a Node with .nvmrc.
      inputs: ['.nvmrc', 'scripts/check-node-runtime.mjs', 'scripts/check-node-runtime.test.mjs',
        'mise.toml', '.circleci/config.yml', 'eas.json', 'apps/meditation/eas.json',
        'package.json', 'apps/meditation/package.json', 'apps/site/package.json', 'tools/e2e/package.json', 'tools/expo-agent/package.json'],
    },
    // The app tsconfigs exclude TesterArmy. Catch a broken journey before
    // starting the heavy batch on an E2E PR and on every release. Keep a
    // whole-tree fingerprint: these tests also import app and backend types.
    {
      name: 'testerarmy-typecheck',
      command: 'npm run test:testerarmy:typecheck',
      when: ['tools/e2e/', ...TOOLING_ENVIRONMENT, ...APP_DOCUMENTS],
      specialised: true,
      requires: TESTERARMY,
    },
    // The checks up to mobile-versions write no file another one reads (their
    // scratch repositories and caches are their own), so they run as one
    // parallel step: one supervised step and machine lock, each check with its
    // own receipt, reuse and result. The step lasts about as long as its
    // longest member, usually the engine tests. A check whose safety beside
    // them is unclear stays serial after them, with its reason.
    // shareBuild opts isolated CPU checks into a bounded PR batch on a
    // large Mac while another verification is running browsers. Every
    // member must opt in. Keep engine, deployment and timing tests out.

    // Its tests read scratch configs only: verify-config checks this file's
    // ENGINE_SHA256 pin, so an edit here does not rerun them.
    {
      name: 'verify-local-engine',
      command: 'npm run test:verify-local',
      parallel: true,
      ...scoped(['scripts/verify-local.mjs', 'scripts/test-verify-local*.mjs', 'scripts/retire-verified-copies.mjs', 'scripts/verify_archive.py', 'scripts/test-platform-contracts.mjs', 'scripts/test-test-auth-permissions-native.mjs', 'scripts/test-auth-setup.mjs', 'scripts/test-support/**', 'scripts/run-verify-tests.mjs', 'tools/e2e/campaign-contexts.mjs',
        // Reached through the imports of the files above.
        'scripts/test-supabase-guard.mjs', 'scripts/test-seed-users.mjs', 'scripts/test-supabase-targets.json',
      ]),
    },
    // The production publish guard of noctalia.app (docs:deploy:prod) against
    // proofs written by this engine in scratch repositories (scratch configs).
    // Also the three production publishes that await it (docs:deploy:prod,
    // web:deploy:prod, server-deploy.js), whose tests mock the guard; verify-config checks their
    // release targets against this file.
    {
      name: 'site-publish-guard',
      command: `node --test ${PUBLISH_GUARD_TESTS.join(' ')} && npm run test:file -- scripts/docs-deploy.test.ts scripts/web-deploy.test.ts scripts/server-deploy.test.ts --json --outputFile="$TMPDIR/publish-$VERIFY_LOCAL_RUN_ID.json"`,
      parallel: true,
      ...scoped([
        'scripts/check-site-publish-proof.mjs',
        'scripts/test-check-site-publish-proof.mjs',
        'scripts/test-support/site-publish-fixture.mjs',
        'scripts/test-support/fixture-lock.mjs',
        ...PUBLISH_GUARD_TESTS,
        'scripts/verify-local.mjs',
        'scripts/docs-deploy.js',
        'scripts/docs-deploy.test.ts',
        'scripts/web-deploy.js',
        'scripts/web-deploy.test.ts',
        'scripts/server-deploy.js',
        'scripts/server-deploy.test.ts',
        'package.json',
        // web-deploy.test.ts checks the vercel@65.2.0 lock entry.
        'package-lock.json',
        'vercel.json',
        'scripts/vercel-ignore-build.mjs',
        // docs-deploy.test.ts reads the real Cloudflare Pages config.
        'docs-src/config/cloudflare-pages.json',
        // Reached through the imports of the files above.
        'scripts/lib/docs-deploy-staging.js', 'scripts/lib/site-release.js', 'scripts/lib/docs-site-config.js', 'scripts/lib/docs-source-utils.js', 'scripts/lib/site-media.js',
      ], JEST_SETTINGS),
    },
    // The test-login guard: refuses the production Supabase project and any
    // project missing from the allowlist, before any network call.
    {
      name: 'test-supabase-guard',
      command: 'node --test scripts/test-test-supabase-guard.mjs scripts/test-test-seed-auth.mjs && npm run test:file -- scripts/expo-safe-runner.test.js',
      parallel: true,
      shareBuild: true,
      ...scoped([
        'scripts/test-supabase-guard.mjs',
        'scripts/test-test-supabase-guard.mjs',
        'scripts/test-supabase-targets.json',
        'scripts/test-seed-users.mjs',
        'scripts/test-auth-setup.mjs',
        'scripts/start-branch-e2e.mjs',
        'scripts/test-test-seed-auth.mjs',
        // The static test scans every script in scripts/.
        'scripts/**',
        // The seed mirrors this fixture's RPC call; the web origin is pinned here.
        'tools/e2e/backend-fixtures.ts',
        'supabase/migrations/20260916185856_hd_illustration_monthly_quota.sql',
        'supabase/migrations/20260316130000_add_dream_sync_revisions.sql',
        'supabase/migrations/20260722124500_add_ai_sync_admission_control.sql',
        'supabase/functions/api/services/aiAdmission.ts',
        'supabase/functions/api/services/storage.ts',
        // The branch login origin is pinned against the e2e port map.
        'tools/e2e/web-ports.mjs',
        '.gitignore',
        // The production ref is pinned against app.json.
        'app.json',
        // Reached through the imports of the files above.
        'supabase/functions/api/lib/constants.ts', 'supabase/functions/api/lib/guestQa.ts', 'supabase/functions/api/lib/http.ts', 'supabase/functions/api/lib/sha256.ts', 'supabase/functions/api/types.ts', 'tools/e2e/app-media-fixtures.ts', 'tools/e2e/web-parity-fixtures.ts', 'tools/e2e/web-engine.ts', 'tools/e2e/web-fixtures.ts', 'tools/e2e/backend-service.ts',
      ], JEST_SETTINGS),
    },
    // Negative target/scheduler cases cannot safely be exercised by a live browser journey.
    {
      name: 'backend-runner-guards',
      command: 'node --test scripts/lib/backend-e2e-local.test.cjs scripts/lib/backend-e2e-process.test.cjs scripts/check-native-supabase-runtime.test.cjs',
      parallel: true,
      ...scoped(['scripts/lib/backend-e2e-local.cjs', 'scripts/lib/backend-e2e-local.test.cjs', 'scripts/run-backend-e2e.cjs',
        'scripts/lib/backend-e2e-process.cjs', 'scripts/lib/backend-e2e-process.test.cjs',
        'scripts/check-native-supabase-runtime.cjs', 'scripts/check-native-supabase-runtime.test.cjs', 'supabase/config.toml']),
    },
    // The backend service against a fake Supabase CLI: its stack is destroyed after a failed or
    // interrupted start, a stop and its owner's death, and TI528 runs only after green journeys.
    // A check of its own: it imports the installed SDK, and a package.json script edit changes
    // the Expo runtime fingerprint. 2 s.
    {
      name: 'backend-service-guards',
      command: 'node --test tools/e2e/backend-service.test.mjs',
      parallel: true,
      requires: TESTERARMY,
      ...scoped(['tools/e2e/backend-service.ts', 'tools/e2e/backend-stack-guard.mjs', 'tools/e2e/backend-service.test.mjs',
        'scripts/lib/backend-e2e-local.cjs', 'tools/e2e/package-lock.json']),
    },
    // CLI/index failures happen before UI journeys; keep both refusal cases local.
    // Default whole-tree inputs are intentional: every newly tracked path matters.
    {
      name: 'repository-hygiene',
      command: 'npm run repository:hygiene && npm run test:repository-hygiene',
      parallel: true,
      shareBuild: true,
    },
    // Import boundaries between the apps (ADR-003): Lucid's bundle reaches no Dreamer file,
    // shared code imports no app. About one second. Whole-tree inputs on purpose: a new
    // folder Lucid starts importing must not reuse an older pass. scripts/mobile-release.js
    // relies on this running on every PR to bump Dreamer alone for a change under apps/dreamer/.
    { name: 'boundaries', command: 'npm run boundaries:check', parallel: true, shareBuild: true },
    // What the agent guides and the build configuration name by path must be in
    // the index, and the platform files Metro picks between must export the same
    // names: a moved file, or an export added to one sibling, fails no compiler
    // and no unit test. About one second. Whole-tree inputs on purpose: the
    // failure is a path that left the tree.
    // Also the lint rules that replaced sentences of the guides (scripts/eslint-noctalia-rules.cjs),
    // on the code each sentence forbade.
    {
      name: 'source-contracts',
      command: 'npm run paths:check && npm run siblings:check && npm run test:source-contracts && node --test scripts/eslint-noctalia-rules.test.cjs scripts/architecture-contract.test.mjs scripts/spec-contracts.test.mjs scripts/lib/mobile-publication.test.cjs',
      parallel: true,
      shareBuild: true,
    },
    // A new public table gets no Data API grant (Supabase from 2026-10-30, and
    // auto_expose_new_tables = false locally): its migration must enable RLS and
    // grant or revoke it for anon, authenticated and service_role.
    {
      name: 'migration-grants',
      command: 'npm run migrations:grants && npm run test:migration-grants',
      parallel: true,
      shareBuild: true,
      inputs: ['supabase/migrations/**', 'scripts/check-migration-grants.cjs', 'scripts/check-migration-grants.test.cjs', 'package.json'],
    },
    // The launchers of the reflection evaluations (credentials, Deno permissions, output
    // paths). Only the reflection:*:check scripts of package.json ran their tests, and no
    // check runs those: found by the test-collection guard below. 1 s. The chat20
    // test also runs its Deno entry on the baseline that entry reads (the other
    // tests mock the spawn): the entry's import folders, so a new import there stays
    // in scope. scripts/verify-local-config.test.js records what the check loads.
    {
      name: 'reflection-launchers',
      command: 'node --test scripts/run-chat20-optimized.test.cjs scripts/run-reflection-evaluation.test.cjs scripts/run-ti559-completion.test.cjs',
      parallel: true,
      ...scoped([
        'scripts/run-chat20-optimized.test.cjs', 'scripts/run-reflection-evaluation.test.cjs', 'scripts/run-ti559-completion.test.cjs',
        'scripts/run-chat20-optimized.cjs', 'scripts/run-reflection-evaluation.cjs', 'scripts/run-ti559-completion.cjs', 'scripts/run-ti559-compact.cjs',
        'supabase/functions/api/evaluation/ti559/', 'supabase/functions/api/lib/', 'supabase/functions/api/services/',
        // Deno resolves the entry's imports with this file.
        'supabase/functions/deno.json',
        'doc_web_interne/docs/qa/ti559-chat20-2026-09-09/results.json',
      ]),
    },
    // Every test file runs in a check: the guard reads these
    // commands and asks Jest, vitest and the e2e CLI what they collect. Five files
    // no runner collected were found by hand, one drifted red unseen. Whole-tree
    // inputs on purpose: a test file added anywhere, or a command that stops
    // naming one, must fail the PR that does it, not the next release. The e2e
    // listings need the TesterArmy install.
    {
      name: 'test-collection',
      command: `${CONFIG_TESTS} -t '^${TEST_COLLECTION_TEST}$' --json --outputFile="$TMPDIR/collection-$VERIFY_LOCAL_RUN_ID.json"`,
      parallel: true,
      shareBuild: true,
      requires: TESTERARMY,
    },
    // Prove the selector, runner and reuse rules before launching the browsers.
    // These suites use fixtures and the installed SDK and can overlap lint/types.
    {
      name: 'parcours-contracts',
      command: 'node --test tools/e2e/zone-filter.test.mjs tools/e2e/decision-verdict.test.mjs tools/e2e/pr-gate.test.mjs tools/e2e/journey-passes.test.mjs tools/e2e/bugbash-prerelease.test.mjs',
      parallel: true,
      ...PARCOURS_SCOPE,
      requires: TESTERARMY,
    },
    // Route declarations are atomically replaced by generate-shared-route-types.
    // tsc keeps its incremental build info in the copy, and a PR run passes it
    // on to the next one (scripts/verify-cache.mjs): 32 s cold, 7 s from the
    // previous copy's build info. TypeScript rechecks what changed; a release
    // starts from nothing. A PR that changes nothing tsc reads (TYPESCRIPT)
    // skips both.
    { name: 'typecheck-app', command: cachedTypecheck('app', 'typecheck:app'), parallel: true, shareBuild: true, inputs: TYPESCRIPT, when: TYPESCRIPT },
    { name: 'typecheck-tests', command: cachedTypecheck('tests', 'typecheck:tests'), parallel: true, shareBuild: true, inputs: TYPESCRIPT, when: TYPESCRIPT },
    // `npm run lint` with ESLint narrowed, in a PR, to the files changed since
    // the merge base and the files importing them (scripts/check-lint-warnings.js
    // --changed); a change to the ESLint config, the packages or the baseline,
    // and every release, lint every file. On PR #570: 190 files of 1,580. The
    // files linted come from the diff: reused only against a merge base with the same tree.
    { name: 'lint', command: 'npm run brand:check && npm run lint:warnings -- --changed', perBase: true, parallel: true, shareBuild: true, inputs: LINT, when: LINT },
    // React Compiler leaves out a component it cannot compile without a word, and the lint misses
    // some: this runs the build's compiler on the files a PR changed, on all of them for a new
    // package set or a release (under a minute). The files come from the diff, like lint.
    {
      name: 'react-compiler',
      command: 'node --test scripts/check-react-compiler.test.cjs && node scripts/check-react-compiler.cjs --changed',
      perBase: true, parallel: true, shareBuild: true, inputs: REACT_COMPILER, when: REACT_COMPILER,
    },
    // All of scripts/ with no warning allowed, for a PR that changes scripts/
    // or what they import (LINT_SCRIPTS): 21 to 29 s.
    { name: 'lint-scripts', command: 'npm run lint:scripts', parallel: true, shareBuild: true, inputs: LINT_SCRIPTS, when: LINT_SCRIPTS },
    // A PR that changes nothing these tests read (DB) skips them: 11 s.
    { name: 'db-contracts', command: DB_CONTRACTS, parallel: true, shareBuild: true, inputs: DB, when: DB },
    // The tests of this configuration, scope guards and the engine pin
    // included, read it and the engine through a child process: Jest relates no
    // change of either to them, so jest-changed never runs them for a PR that
    // only edits a scope. Only the exact case already in test-collection
    // runs separately. Jest still runs the entire file outside these checks.
    {
      name: 'verify-config',
      command: `${CONFIG_TESTS} -t '^(?!${TEST_COLLECTION_TEST}$)' --json --outputFile="$TMPDIR/config-$VERIFY_LOCAL_RUN_ID.json"`,
      parallel: true,
      shareBuild: true,
      // scripts/: the scope guards walk the quoted specifiers of every script and script test, so
      // an edit there can break them (a test example naming a real module did, unseen, in #824).
      when: ['verify-local.config.mjs', 'scripts/verify-local.mjs', '.gitattributes', 'scripts/'],
    },
    // These read only the files of their `when` (and EAS_WORKFLOW_READS): a
    // pass is reused by a later commit that leaves them as they were, as a PR
    // that never touched them skips the check.
    { name: 'ci-contracts', command: CI_CONTRACTS, parallel: true, inputs: CI_CONTRACT_READS, when: CI_CONTRACT_READS },
    { name: 'eas-workflow-contracts', command: EAS_WORKFLOW_CONTRACTS, parallel: true, inputs: EAS_WORKFLOW_READS, when: EAS_WORKFLOWS },
    // The Mac mini simulator campaign (npm run release:simulators): its plan, profiles and report.
    {
      name: 'release-simulators', command: 'node --test scripts/release-simulators.test.mjs scripts/campaign-storage.test.mjs',
      parallel: true,
      ...scoped(['tools/e2e/package.json', '.nvmrc', 'scripts/release-simulators.mjs', 'scripts/release-simulators.test.mjs', 'scripts/campaign-storage.mjs', 'scripts/campaign-storage.test.mjs', 'tools/e2e/native-release.mjs', 'tools/e2e/qualification.mjs', 'tools/e2e/persona-models.mjs', 'tools/e2e/web-ports.mjs',
        // Reached through the imports of the files above.
        'scripts/test-auth-setup.mjs', 'scripts/test-supabase-guard.mjs', 'scripts/test-seed-users.mjs', 'tools/e2e/persona-contract.mjs', 'scripts/ios-native-preflight.js', 'scripts/lib/local-workspace.js',
      ]),
    },
    // The atlas tooling of the site (pack, handoff, receipt, gallery, rollout report). Its tests copy
    // the live catalogue and atlas configuration into scratch repositories, so a content change that
    // breaks an expectation fails here, in the PR that makes it: unrun, one had drifted red.
    {
      name: 'atlas-tools',
      command: 'node --test scripts/atlas-pack-cases.mjs scripts/atlas-workflow-cases.mjs',
      parallel: true,
      shareBuild: true,
      ...scoped(ATLAS_TOOLS),
    },
    // The refusals of the iPhone sandbox purchase campaign (foreign target, abandoned attempt, stale
    // receipt): no runner collected them. A check of its own, not a line of the package's guards
    // script: a package.json script edit changes the Expo runtime fingerprint. 0.1 s.
    {
      name: 'iphone-sandbox-guards',
      command: 'node --test tools/e2e/iphone-sandbox-guards.test.mjs',
      parallel: true,
      ...scoped(['tools/e2e/iphone-sandbox-guards.ts', 'tools/e2e/iphone-sandbox-guards.test.mjs']),
    },
    // The tests that assert on the installed packages themselves: the Metro stubs against the
    // sources they target, Atlas against its expo-server, and the resolved config of every
    // plugin. A dependency update relates no Jest test to the lockfile, so jest-changed never
    // picked them: the enriched-markdown editor stub went dead on a 1.2.0 update and only a
    // release would have failed. The lockfile is in every fingerprint; patch-package rewrites
    // what is installed without it, hence patches/. About 2 s.
    {
      name: 'installed-package-contracts',
      command: 'npm run test:file -- scripts/metro-native-stubs.test.js scripts/expo-atlas-compat.test.js scripts/without-dev-launcher-local-network.test.js scripts/lucid-capabilities-introspection.test.js',
      parallel: true,
      ...scoped([
        'scripts/metro-native-stubs.test.js',
        'scripts/expo-atlas-compat.test.js',
        'scripts/without-dev-launcher-local-network.test.js',
        'scripts/lucid-capabilities-introspection.test.js',
        'package.json',
        'package-lock.json',
        'patches/**',
        'scripts/metro-native-stubs.js',
        'scripts/metro-shims/**',
        // What the two config tests resolve: the app config and every plugin it lists.
        'app.json',
        'app.config.ts',
        'eas.json',
        'plugins/**',
        'release/mobile-versions.json',
      ], JEST_SETTINGS),
    },
    // A bad version pin fails before push rather than at publication (offline, 0.1 s).
    { name: 'mobile-versions', command: 'node scripts/mobile-release.js verify --app all', parallel: true, inputs: MOBILE_VERSIONS, when: MOBILE_VERSIONS },

    // ---- Serial from here.
    // jest-changed: its own workers fill the machine, and a test under Jest's
    // 5 s timeout would flake beside the step above. It stays after the
    // batch, with at most three workers when sharing with a browser PR.
    // Root Jest tests related to the files changed since the merge-base with
    // origin/master, or the engine's VERIFY_LOCAL_MERGE_BASE
    // (scripts/run-jest-changed.js). Whole tree: tests read files.
    // Picks its tests from the diff: reused only against a merge base with the same tree.
    // JEST_CHANGED_SINCE would override that base (HEAD selects no test), so
    // the check never inherits it. Workers come from jest.config.js: on PR
    // #570's 1,314 related tests, 95 s in band against 42 s on 4 workers. A PR
    // run keeps Jest's cache in the shared git directory (the copy's path stays
    // the same from one run to the next): 24 s cold, 8 s warm on components/.
    // A PR changing no file Jest can relate a test to (JEST) skips it. One that
    // updates the packages runs every test: Jest relates none to a lockfile (#675
    // broke the password reset links, and only the release run saw it).
    // Only fresh full coverage in this PR's copy can remove duplicate
    // configuration or publication suites. All other tests remain selected.
    {
      name: 'jest-changed',
      perBase: true,
      when: JEST,
      command: 'npm run test:changed -- --watchman=false --filter=./scripts/verified-jest-filter.cjs',
      env: { JEST_CHANGED_SINCE: '' },
    },
    // The two time budgets (the journal's combined filters, Lucid's dream atlas), in a PR that
    // changes app code: what they time imports across Dreamer's journal and dream modules and
    // Lucid's library, so the scope is the app folders, not a list. A release runs them too (the
    // engine asks every PR check of a release): about 2 s. Serial: measured beside the parallel
    // step, a budget would be the machine's.
    {
      name: 'time-budgets', siteWhen: true,
      command: 'npx vitest run --config vitest.config.mts tests/perf',
      when: ['apps/dreamer/', 'apps/lucid/', 'shared/', ...UNIT_TESTS, 'tests/perf/', 'vitest.config.mts', 'vitest.setup.ts', 'tests/*-stub.ts', 'tests/*-stub.tsx', 'package.json', 'package-lock.json', ...APP_DOCUMENTS],
    },
    // dependency-security: its probes give a child process 2 s.
    {
      name: 'dependency-security',
      command: 'node --test scripts/dependency-security.test.mjs scripts/dependency-security-scope.test.mjs scripts/dependency-parity.test.mjs',
      env: { DEPENDENCY_SECURITY_PROJECT: 'root' },
      when: ['package.json', 'package-lock.json', 'apps/meditation/package.json', 'apps/meditation/package-lock.json', 'apps/site/package.json', 'apps/site/package-lock.json', '.npmrc', 'tools/braces/', 'tools/image-size-compat/', 'scripts/dependency-security*.mjs', 'scripts/dependency-parity.test.mjs'],
    },
    // Independent lockfiles must exercise their own installed graph. A patched
    // root package cannot qualify Meditation, the legacy docs or site tooling.
    {
      name: 'dependency-security-meditation', command: 'node --test scripts/dependency-security.test.mjs',
      env: { DEPENDENCY_SECURITY_PROJECT: 'meditation' },
      when: ['apps/meditation/package.json', 'apps/meditation/package-lock.json', 'apps/meditation/.npmrc', 'tools/braces/', 'tools/image-size-compat/', 'scripts/dependency-security*.mjs'],
      requires: MEDITATION_DEPS,
    },
    {
      name: 'dependency-security-documentation', command: 'node --test scripts/dependency-security.test.mjs',
      env: { DEPENDENCY_SECURITY_PROJECT: 'documentation' },
      when: ['doc_web_interne/docs/package.json', 'doc_web_interne/docs/package-lock.json', 'doc_web_interne/docs/.npmrc', 'tools/braces/', 'scripts/dependency-security*.mjs'],
      requires: {
        command: 'test -d doc_web_interne/docs/node_modules',
        hint: 'install the standalone documentation dependencies first: (cd doc_web_interne/docs && npm ci)',
      },
    },
    {
      name: 'dependency-security-site', command: 'node --test scripts/dependency-security.test.mjs',
      env: { DEPENDENCY_SECURITY_PROJECT: 'site' },
      when: ['apps/site/package.json', 'apps/site/package-lock.json', 'apps/site/.npmrc', 'scripts/dependency-security*.mjs'],
      requires: {
        command: 'test -d apps/site/node_modules',
        hint: 'install the standalone site dependencies first: (cd apps/site && npm ci)',
      },
    },
    // meditation: its Jest keeps two workers so that contention does not eat
    // async test deadlines. edge-functions: Deno may update the linked
    // supabase/functions/node_modules (nodeModulesDir auto) that lint resolves.
    { name: 'meditation', siteWhen: true, command: MEDITATION_CHECKS, inputs: MEDITATION, when: MEDITATION, requires: MEDITATION_DEPS },
    { name: 'edge-functions', command: EDGE_CHECKS, inputs: EDGE_READS, when: EDGE, releaseAlways: true, specialised: true, requires: DENO },
    // Let the two serial browser gates see the clean PR diff before the site
    // build rewrites tracked assets. Each run starts its own Metro on a
    // free port; a gate overlaps its own runs within a worker budget that follows
    // the machine's load (gateBudget and gateLanes in tools/e2e/pr-gate.mjs), and
    // plays a file's journeys side by side. The parcours leave out the journeys
    // that already passed on the same inputs (tools/e2e/journey-passes.mjs): a
    // rerun after a red journey plays the red one and what its fix changed.
    // Measured on a 37-file onboarding diff (116 journeys), Mac mini under a load
    // of 12 to 30: parcours 241 to 273 s before, 106 to 140 s after; 10 s when
    // every journey is reused, 22 s after a fix in one journey file.
    // Web only, no Actions. No model unless OPENAI_API_KEY is set: the
    // decision model then judges the parcours the zones leave out (zones.mjs).
    // A diff with no web zone exits 0, or with the key, no Dreamer app path.
    // A touched zone without the Node version in .nvmrc, tools/e2e/node_modules or Chromium
    // fails the probe: the proof is incomplete, not passed. No `targets`:
    // the engine applies targets on release only, which would drop these
    // checks from verify:pr. On a published master the diff is empty.
    {
      name: 'parcours-touches', siteWhen: true,
      command: 'npm run test:e2e:parcours',
      ...PARCOURS_SCOPE,
      specialised: true,
      requires: {
        command: 'node tools/e2e/pr-gate.mjs probe parcours',
        installHere: true,
        hint: 'a diff that touches a web app zone needs the Node version in .nvmrc, tools/e2e/node_modules (`npm run test:testerarmy:setup`) and Chromium (`npm run test:testerarmy:browsers`): install them on this machine and run the journeys here. If this probe fails the proof is incomplete: do not push. A diff with no app zone does not need the browser and the probe passes',
      },
    },
    {
      name: 'smoke-journeys', siteWhen: true,
      command: 'npm run test:e2e:smoke',
      when: SMOKE_WHEN,
      inputs: E2E_GATE_READS,
      perBase: true,
      specialised: true,
      requires: {
        command: 'node tools/e2e/pr-gate.mjs probe smoke',
        installHere: true,
        hint: 'a Dreamer app diff needs the Node version in .nvmrc, tools/e2e/node_modules (`npm run test:testerarmy:setup`) and Chromium (`npm run test:testerarmy:browsers`): install them on this machine and run the smoke journeys here. If this probe fails the proof is incomplete: do not push. A diff that touches neither Dreamer app paths nor the SMOKE_STACK paths of tools/e2e/zones.mjs (dependencies, build config, the mock web app, the e2e runner and its shared web helpers) does not need the browser and the probe passes',
      },
    },

    // The site's scope test runs with the site check: a PR that wires a new
    // script into the site build without adding it to SITE fails here, before
    // later PRs that touch only that script skip the check. It also reads the
    // config and the engine, so a change to either reruns a reused pass.
    // Serial and after the checks above: docs:build rewrites the tracked
    // data/site-manifest.json that lint-scripts reads, and writes docs/.
    {
      name: 'site',
      command: `npm run docs:build && npm run docs:check && npm run test:file -- scripts/verify-local-config.test.js -t '${SITE_SCOPE_TEST}'`,
      inputs: [...SITE, ...SITE_SCOPE_TEST_READS],
      when: SITE,
    },

    // ---- verify:release only: the full local validation, then the delivered builds.
    // The pins and CI contracts are already in every release: mobile-versions
    // and ci-contracts above run whatever their `when`.
    {
      name: 'release-contracts',
      command: 'EXPO_OFFLINE=1 npm run dependencies:check && npm run boundaries:check',
      kinds: ['release'],
    },
    { name: 'jest-full', command: 'npm run test:fast', kinds: ['release'] },
    // The Vercel web app, rebuilt for the delivered commit. Every release runs
    // `site` above on that commit too.
    // `targets: ['app']` marks what only an app release runs (npm run
    // verify:release, which web:deploy:prod requires); npm run
    // verify:release:site, for the static site, leaves it out.
    { name: 'web-build', command: 'npm run build:web', kinds: ['release'], targets: ['app'], perCommit: true },
    // The app's CDN paintings (assets/remote/app-media.json) must all be in the CDN
    // read-back receipt before an app build or OTA references them.
    { name: 'app-media-published', command: 'node --test scripts/app-media-release.test.mjs', kinds: ['release'], targets: ['app'] },
    {
      name: 'e2e-backend',
      // TI528 runs on the same stack once every journey passed: the only real-database
      // proof of cursor traversal, RLS on Storage, concurrent quota claims and leases.
      command: 'npm run test:e2e:backend -- --mail --qualify-ti528',
      kinds: ['release'],
      targets: ['app'],
      specialised: true,
      // The probe only answers whether the native Supabase runtime can start here
      // (pinned CLI 2.119+, Linux amd64/arm64 with glibc 2.35+ or macOS 14+ on Apple
      // silicon). When it fails the check is unavailable, never passed; when it
      // succeeds the journeys really run and must pass.
      requires: {
        command: 'node scripts/check-native-supabase-runtime.cjs',
        hint: 'native Supabase runtime, no Docker: needs Linux glibc>=2.35 (WSL2 on Windows) or macOS 14+ Apple silicon, the pinned CLI from `npm ci` and Chromium (`npm run test:testerarmy:browsers`); if this machine cannot, a machine where the probe passes runs it and passes --external e2e-backend="owner-machine: <host> <note> on <SHA>" (the fixed evidence keyword); until then the proof is incomplete: do not push, report it as a blocker',
      },
    },
    {
      name: 'testerarmy-tooling',
      command: 'npm run test:testerarmy:guards',
      kinds: ['release'],
      specialised: true,
      requires: TESTERARMY,
    },
    // The noctalia.app browser campaign: only a site release (npm run
    // verify:release:site, `release --target site`, which docs:deploy:prod
    // requires) runs it, since the web app and mobile releases do not ship the
    // site. It drives the docs/ that `site` built earlier in this copy.
    {
      name: 'testerarmy-site',
      command: 'npm run test:testerarmy:site',
      env: siteShardEnv(process.platform, availableParallelism(), process.env),
      // Release the machine lock between SDK shards. Only the complete union qualifies.
      e2eShards: 4,
      kinds: ['release'],
      targets: ['site'],
      specialised: true,
      requires: TESTERARMY,
    },
    { name: 'testerarmy-dreamer', command: DREAMER_PASSES, kinds: ['release'], targets: ['app'], specialised: true, requires: TESTERARMY },
    { name: 'testerarmy-lucid', command: 'npm run test:testerarmy:lucid', kinds: ['release'], targets: ['app'], specialised: true, requires: TESTERARMY },
    {
      name: 'testerarmy-meditation',
      command: 'npm run test:testerarmy:meditation',
      kinds: ['release'],
      targets: ['app'],
      specialised: true,
      requires: { command: `${TESTERARMY.command} && ${MEDITATION_DEPS.command}`, installHere: true, hint: `${TESTERARMY.hint}; ${MEDITATION_DEPS.hint}` },
    },
    // Repros written by npm run test:bugbash:prerelease. Empty is a pass.
    // Not in the PR gate. Mock mode comes from e2e.config.ts; E2E_BUGBASH only
    // adds tests/bugbash to the glob.
    {
      name: 'bugbash-repros',
      command: 'npm run test:bugbash:repros',
      kinds: ['release'],
      targets: ['app'],
      specialised: true,
      requires: TESTERARMY,
    },
  ],
  hook: {
    // Tracked runtime profiles: EXPO_PUBLIC_* values and publishable keys only.
    allow: ['.env.lucid', '.env.lucid.mock', '.env.lucid.teststore', '.env.mock', '.env.playstore', '.env.teststore'],
    // PEM parsers that strip the header of a key read from the environment.
    secretAllow: ['supabase/functions/api/lib/appleTokenRevoke.ts', 'supabase/functions/api/lib/playIntegrity.ts'],
    checks: [],
  },
};
