// The checks of this repository, and the paths that start them. GitHub Actions
// reads it through scripts/ci-checks.mjs, which decides what can merge:
//   a pull request  the checks its diff touches (`when`), those without `when`,
//                   and the whole Jest suite;
//   master          all of them, `masterOnly` included.
// The `byHand` ones need a browser campaign or a native backend: run them on a
// machine, before a release, with `node scripts/ci-checks.mjs run <check>...`.
//
// `parallel`: writes nothing a neighbour reads, so it runs beside the others.
// `requires`: a probe of what the check needs installed. A red probe fails it.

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
// or the lint. scripts/ci-checks-config.test.js keeps them out of both
// import graphs.
const AGENT_META = ['.mcp.json', 'skills-lock.json', '.vscode/', '.agents/', '.github/', 'tools/expo-agent/'];

// A scope that takes everything but these globs: `!` takes back what the globs before it took.
const not = (globs) => globs.map((glob) => `!${glob}`);

// A check of the tooling itself: its files and every local module they import
// (scripts/ci-checks-config.test.js walks those imports and refuses a list that
// misses one), the pinned Node, the packages, this file for its command and, for
// a Jest run, the Jest settings.
const TOOLING_ENVIRONMENT = ['.nvmrc', 'mise.toml', 'package.json', 'package-lock.json', 'ci-checks.config.mjs'];
const JEST_SETTINGS = ['jest.config*.js', 'jest.setup.ts', 'babel.config.js'];
const scoped = (files, alsoWhen = []) => ({ when: [...new Set([...files, ...TOOLING_ENVIRONMENT, ...alsoWhen])] });

// What the two tsc programs (tsconfig.json, tsconfig.test.json) can read: the
// TypeScript sources their include patterns take, everything under tests/
// (tsconfig.test.json takes tests/**/*), the JSON their sources import, the
// tsconfigs, package.json and package-lock.json (the installed types), the
// route files the type generator lists, and the scripts of the command. No
// asset, document, site page or site data: a PR changing only those skips
// both typechecks. scripts/ci-checks-config.test.js lists both programs and
// checks that every tracked file they read is in this scope.
const TYPESCRIPT = [
  '**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts', '**/*.json', 'tests/', 'app/',
  'scripts/generate-shared-route-types.cjs', 'scripts/lib/replace-file.cjs',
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
// or EAS workflow: scripts/ci-checks-config.test.js checks it on the
// import graph scripts/check-lint-warnings.js reads.
// The navigation renderer and its tests import the same labels as the reader.
const REVERIE_COPY = 'docs-src/experience/reverie-copy.json';
const LINT = ['**', ...not(DOCS), ...not(SITE_ONLY), REVERIE_COPY, ...not(AGENT_META), '!supabase/migrations/', '!.eas/'];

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

// What `docs:build` and `docs:check` read: every tracked file they opened,
// traced with strace on master 3cd790554, plus the scripts their require graph
// reaches on other paths (scripts/ci-checks-config.test.js keeps the list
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
  'site-media', 'symbol-image-assets', 'symbol-locales', 'symbol-matter', 'symbol-relief',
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

// Deno runtime sources; the Edge tests also read supabase/migrations, and
// tools/dev-local imports the target guard.
const EDGE = ['supabase/functions/', 'supabase/migrations/', 'mise.toml', 'tools/dev-local/', 'scripts/lib/backend-e2e-local.cjs'];

// What ci-contracts reads: the GitHub Actions workflows and the runner they
// call, with this file and the helpers it imports, the e2e install manifests and
// tools, and the switches that keep a push from publishing (Vercel Git
// deployments off, its ignored-build step).
const CI_CONTRACT_READS = [
  'scripts/ci-checks.mjs', 'scripts/ci-checks.test.mjs', 'ci-checks.config.mjs', 'scripts/lib/checks.mjs',
  'scripts/verify-pr.mjs', 'scripts/verify-pr.test.mjs', 'scripts/lib/push-guard.mjs',
  'mise.toml', 'package.json', '.nvmrc',
  'vercel.json', 'scripts/vercel-ignore-build.mjs', 'scripts/deploy-switches.test.mjs', '.github/',
  'tools/e2e/package.json', 'tools/e2e/package-lock.json', 'tools/e2e/compat/',
  'tools/e2e/benchmark-setup.mjs', 'tools/e2e/benchmark-setup.test.mjs',
  'tools/e2e/install-browsers.mjs', 'tools/e2e/install-browsers.test.mjs',
];
const CI_CONTRACTS = 'node --test scripts/ci-checks.test.mjs scripts/verify-pr.test.mjs tools/e2e/benchmark-setup.test.mjs tools/e2e/install-browsers.test.mjs scripts/deploy-switches.test.mjs';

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
  '&& node --test scripts/ai-daily-budget-migration.test.cjs scripts/dream-sync-limits-migration.test.cjs scripts/ios-app-attest-migration.test.cjs scripts/apple-token-privacy-migration.test.cjs scripts/dream-erasure-migration.test.cjs',
  // The product-scoped RPC guards and the journal import grants of the TI560 migrations.
  '&& node --test scripts/ti560/sql-guards.test.cjs scripts/ti560/import-contract.test.cjs',
].join(' ');

// What db-contracts reads: the migrations, the database contract manifest and
// the API sources its tests compare with them (supabase/), the tests and the
// scripts they load (scripts/; the site configuration one of them loads reads
// docs-src/config and docs-src/locales), the two app files the tests read,
// Jest (its Expo project reads tsconfig.json) and the packages (PGlite).
// scripts/ci-checks-config.test.js runs the tests with every file they read
// recorded and checks them against this list.
const DB = [
  'supabase/', 'scripts/', 'apps/dreamer/features/quota/limits.ts', 'shared/analytics/productAnalytics.ts',
  'docs-src/config/', 'docs-src/locales/', 'jest.config*.js', 'babel.config.js', 'tsconfig.json',
  'package.json', 'package-lock.json', '.npmrc',
  // Read when Jest's cache is cold, as on a new machine.
  'tests/jest/text-asset-transformer.js',
];

const MEDITATION_CHECKS = [
  'node scripts/check-monorepo-boundaries.js --meditation',
  'cd apps/meditation',
  'EXPO_OFFLINE=1 npm run dependencies:check',
  'npm run typecheck',
  'npm run lint',
  'npm test -- --ci',
].join(' && ');
const MEDITATION_DEPS = {
  command: 'test -d apps/meditation/node_modules',
  hint: 'install Meditation first: npm ci --prefix apps/meditation',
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
const DENO = {
  command: 'deno --version',
  hint: 'install Deno 2.9.8 (`mise install`)',
};

const TESTERARMY = {
  command: 'test -d tools/e2e/node_modules/@e2e-dev/web',
  hint: 'install the browser tooling: npm run test:testerarmy:setup && npm run test:testerarmy:browsers',
};

const BROWSER = 'it needs the Node version in .nvmrc, tools/e2e/node_modules (`npm run test:testerarmy:setup`) and Chromium (`npm run test:testerarmy:browsers`)';

// Unit tests and snapshots under the app folders: no bundle loads them and
// jest-changed runs them (isUnitTestPath in tools/e2e/zones.mjs).
const UNIT_TESTS = ['!**/__tests__/', '!**/*.test.*', '!**/*.snap'];

// A Markdown file under an app folder (a README, Meditation's AGENTS.md): no
// bundle loads it (metro.config.js assetExts has no md), so it starts no web
// journey (isDocumentPath in tools/e2e/zones.mjs). Last in a scope: a negation
// takes back what the globs before it took.
const APP_DOCUMENTS = ['!**/*.md', '!**/*.mdx'];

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
  'tools/e2e/managed-app.ts',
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
// the check is skipped. The command still no-ops when the diff has no
// named zone (see tools/e2e/pr-gate.mjs).
export const PARCOURS_WHEN = [
  'app/', 'shared/', 'apps/dreamer/', 'apps/lucid/', 'apps/meditation/',
  ...UNIT_TESTS,
  'tools/e2e/zones.mjs', 'tools/e2e/zones.d.mts', 'tools/e2e/zone-filter.ts', 'tools/e2e/zone-filter.test.mjs',
  'tools/e2e/test-ids.test.mjs',
  'tools/e2e/decision-verdict.mjs', 'tools/e2e/decision-verdict.d.mts', 'tools/e2e/decision-verdict.test.mjs',
  'tools/e2e/pr-gate.mjs', 'tools/e2e/pr-gate.test.mjs', 'tools/e2e/fully-parallel.test.mjs', 'tools/e2e/e2e.config.ts', 'tools/e2e/e2e.bugbash.config.ts',
  'tools/e2e/run.mjs', 'tools/e2e/persona-models.mjs', 'tools/e2e/persona-models.d.mts',
  'tools/e2e/dreamer-personas.ts', 'tools/e2e/companion-personas.ts',
  'tools/e2e/bugbash-prerelease.mjs', 'tools/e2e/bugbash-prerelease.test.mjs', 'tools/e2e/web-parity-fixtures.ts',
  // Shared steps of web journeys (SHARED_JOURNEY_STEPS in zones.mjs): a change runs their importers.
  'tools/e2e/web-journeys.ts', 'tools/e2e/traced-parity-test.ts', 'tools/e2e/onboarding-fixtures.ts',
  // Every web journey of the three campaigns: a changed journey runs (pr-gate.mjs changedJourneyProduct).
  'tools/e2e/tests/dreamer*.web.e2e.ts', 'tools/e2e/tests/lucid.*web.e2e.ts', 'tools/e2e/tests/meditation.web.e2e.ts',
  'tools/e2e/tests/bugbash/', 'ci-checks.config.mjs',
  // The installed packages: an update runs every web journey (DEPENDENCIES in zones.mjs).
  'package-lock.json', 'patches/', 'tools/e2e/package-lock.json',
  // The one server file the web app loads (zone reflexion).
  'supabase/functions/api/lib/selfHarmSupport.ts',
  ...APP_DOCUMENTS,
];

// The selector tests and the journeys it selects use the same diff and mode.
const PARCOURS_SCOPE = {
  when: PARCOURS_WHEN,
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

export default {
  // Every check that uses a diff takes its base from CI_CHECKS_MERGE_BASE
  // (tools/e2e/pr-gate.mjs, scripts/check-lint-warnings.js,
  // scripts/check-react-compiler.cjs, scripts/run-jest-changed.js).
  // The scripts these checks run: changing them changes what a pass proves, so
  // GitHub Actions flags them for the owner's review like this file.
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
    'scripts/ci-checks-config.test.js',
    'scripts/dependency-security.test.mjs',
    'scripts/dependency-security-scope.test.mjs',
    'scripts/pre-push-hook.test.js',
    // The EAS workflows and their config: any edit needs the owner's review
    // (the release gate only catches honest mistakes).
    '.eas/workflows/**',
    'eas.json',
    // The Android release guards and their suites.
    'scripts/check-android-release-ref.js',
    'scripts/check-android-release-gates.js',
    'tools/e2e/qualification.mjs',
    'scripts/android-release-smoke-workflow.test.js',
    'scripts/check-android-release-ref.test.js',
    'scripts/check-android-release-gates.test.js',
    // Every production publish asks this guard first.
    'scripts/publish-guard.mjs',
    'scripts/publish-guard.test.mjs',
    // The noctalia.app production publish.
    'scripts/docs-deploy.js',
    'scripts/docs-deploy.test.ts',
    'scripts/docs-release-check.js',
    'scripts/check-docs-deploy-surface.js',
    'tools/e2e/site-pack-profile.ts',
    'tools/e2e/site-pack-reference.json',
    // The Cloudflare Pages project, production and preview branches docs-deploy.js reads.
    'docs-src/config/cloudflare-pages.json',
    // The Vercel web app production publish (web:deploy:prod).
    'scripts/web-deploy.js',
    'scripts/web-deploy.test.ts',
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
    'tools/e2e/persona-models.mjs',
    'tools/e2e/bugbash-prerelease.mjs',
    // The suites ci-contracts runs.
    'scripts/ci-checks.test.mjs',
    'scripts/deploy-switches.test.mjs',
  ],
  checks: [
    // First and alone: under another Node, no other result means anything.
    { name: 'node-runtime', command: 'node scripts/check-node-runtime.mjs && node --test scripts/check-node-runtime.test.mjs' },
    // The app tsconfigs exclude TesterArmy: this catches a broken journey before the browsers start.
    {
      name: 'testerarmy-typecheck',
      command: 'npm run test:testerarmy:typecheck',
      when: ['tools/e2e/', ...TOOLING_ENVIRONMENT, ...APP_DOCUMENTS],
      requires: TESTERARMY,
    },

    // ---- Side by side.
    // What every production publish asks first (docs:deploy:prod, web:deploy:prod,
    // an over-the-air update, a store build).
    {
      name: 'publish-guard',
      command: 'node --test scripts/publish-guard.test.mjs',
      parallel: true,
      ...scoped([
        'scripts/publish-guard.mjs', 'scripts/publish-guard.test.mjs', 'scripts/lib/checks.mjs',
        'scripts/lib/app-media.js', 'scripts/lib/site-media.js', 'scripts/lib/docs-source-utils.js',
      ]),
    },
    // The test-login guard: refuses the production Supabase project and any
    // project missing from the allowlist, before any network call.
    {
      name: 'test-supabase-guard',
      command: 'node --test scripts/test-test-supabase-guard.mjs scripts/test-test-seed-auth.mjs scripts/test-test-auth-permissions-native.mjs && npm run test:file -- scripts/expo-safe-runner.test.js',
      parallel: true,
      ...scoped([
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
        'tests/expo-ui-stub.tsx', 'supabase/functions/api/lib/constants.ts', 'supabase/functions/api/lib/guestQa.ts', 'supabase/functions/api/lib/http.ts', 'supabase/functions/api/lib/sha256.ts', 'supabase/functions/api/types.ts', 'tools/e2e/app-media-fixtures.ts', 'tools/e2e/web-parity-fixtures.ts', 'tools/e2e/web-engine.ts', 'tools/e2e/web-fixtures.ts', 'tools/e2e/backend-service.ts',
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
    {
      name: 'backend-service-guards',
      command: 'node --test tools/e2e/backend-service.test.mjs',
      parallel: true,
      requires: TESTERARMY,
      ...scoped(['tools/e2e/backend-service.ts', 'tools/e2e/backend-stack-guard.mjs', 'tools/e2e/backend-service.test.mjs',
        'scripts/lib/backend-e2e-local.cjs', 'tools/e2e/package-lock.json']),
    },
    // Always: every newly tracked path matters.
    { name: 'repository-hygiene', command: 'npm run repository:hygiene && npm run test:repository-hygiene', parallel: true },
    // Import boundaries between the apps (ADR-003): Lucid's bundle reaches no Dreamer file, shared
    // code imports no app. Always: scripts/mobile-release.js relies on it to bump Dreamer alone for
    // a change under apps/dreamer/.
    { name: 'boundaries', command: 'npm run boundaries:check', parallel: true },
    // What the agent guides and the build configuration name by path must be in
    // the index, and the platform files Metro picks between must export the same
    // names: a moved file, or an export added to one sibling, fails no compiler
    // and no unit test. Always: the failure is a path that left the tree.
    // Also the lint rules that replaced sentences of the guides (scripts/eslint-noctalia-rules.cjs),
    // on the code each sentence forbade.
    {
      name: 'source-contracts',
      command: 'npm run paths:check && npm run siblings:check && npm run test:source-contracts && node --test scripts/eslint-noctalia-rules.test.cjs scripts/architecture-contract.test.mjs scripts/spec-contracts.test.mjs scripts/lib/mobile-publication.test.cjs',
      parallel: true,
    },
    // A new public table gets no Data API grant (Supabase from 2026-10-30, and
    // auto_expose_new_tables = false locally): its migration must enable RLS and
    // grant or revoke it for anon, authenticated and service_role.
    { name: 'migration-grants', command: 'npm run migrations:grants && npm run test:migration-grants', parallel: true },
    // The launchers of the reflection evaluations (credentials, Deno permissions, output paths).
    // The chat20 test also runs its Deno entry on the baseline that entry reads: hence the entry's
    // import folders.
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
    // The selector and the runner of the web journeys, on fixtures, before any browser.
    {
      name: 'parcours-contracts',
      command: 'node --test tools/e2e/zone-filter.test.mjs tools/e2e/decision-verdict.test.mjs tools/e2e/pr-gate.test.mjs tools/e2e/fully-parallel.test.mjs tools/e2e/bugbash-prerelease.test.mjs',
      parallel: true,
      ...PARCOURS_SCOPE,
      requires: TESTERARMY,
    },
    { name: 'typecheck-app', command: 'npm run typecheck:app', parallel: true, when: TYPESCRIPT },
    { name: 'typecheck-tests', command: 'npm run typecheck:tests', parallel: true, when: TYPESCRIPT },
    // On a pull request, ESLint reads the files changed and those importing them
    // (scripts/check-lint-warnings.js --changed); a change to its config, the
    // packages or the baseline, and master, lint every file.
    { name: 'lint', command: 'npm run brand:check && npm run lint:warnings -- --changed', parallel: true, when: LINT },
    // React Compiler leaves out a component it cannot compile without a word, and the lint misses
    // some: this runs the build's compiler on the files a PR changed, on all of them for a new
    // package set or on master.
    {
      name: 'react-compiler',
      command: 'node --test scripts/check-react-compiler.test.cjs && node scripts/check-react-compiler.cjs --changed',
      parallel: true, when: REACT_COMPILER,
    },
    // All of scripts/, with no warning allowed.
    { name: 'lint-scripts', command: 'npm run lint:scripts', parallel: true, when: LINT_SCRIPTS },
    { name: 'db-contracts', command: DB_CONTRACTS, parallel: true, when: DB },
    { name: 'ci-contracts', command: CI_CONTRACTS, parallel: true, when: CI_CONTRACT_READS },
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
    // breaks an expectation fails here, in the PR that makes it.
    {
      name: 'atlas-tools',
      command: 'node --test scripts/atlas-pack-cases.mjs scripts/atlas-workflow-cases.mjs',
      parallel: true,
      ...scoped(ATLAS_TOOLS),
    },
    // The refusals of the iPhone sandbox purchase campaign (foreign target, abandoned attempt, stale receipt).
    {
      name: 'iphone-sandbox-guards',
      command: 'node --test tools/e2e/iphone-sandbox-guards.test.mjs',
      parallel: true,
      ...scoped(['tools/e2e/iphone-sandbox-guards.ts', 'tools/e2e/iphone-sandbox-guards.test.mjs']),
    },
    // A bad version pin fails here rather than at publication (offline, 0.1 s).
    { name: 'mobile-versions', command: 'node scripts/mobile-release.js verify --app all', parallel: true, when: MOBILE_VERSIONS },

    // ---- One at a time: they fill the machine, or write files a neighbour reads.
    // The whole Jest suite, on every run: some tests read files no import leads
    // to, so a selection from the diff lets some break. It must stay unfiltered:
    // no other check names a suite it already runs.
    { name: 'jest-full', command: 'npm run test:fast' },
    // In its place on the macOS and Windows runners of a pull request, which take
    // twice the time: the tests the diff selects (scripts/run-jest-changed.js).
    { name: 'jest-changed', command: 'npm run test:changed -- --watchman=false' },
    // The two time budgets (the journal's combined filters, Lucid's dream atlas).
    // Beside other checks, a budget would be the machine's.
    {
      name: 'time-budgets',
      command: 'npx vitest run --config vitest.config.mts tests/perf',
      when: ['apps/dreamer/', 'apps/lucid/', 'shared/', ...UNIT_TESTS, 'tests/perf/', 'vitest.config.mts', 'vitest.setup.ts', 'tests/*-stub.ts', 'tests/*-stub.tsx', 'package.json', 'package-lock.json', ...APP_DOCUMENTS],
    },
    // Its probes give a child process 2 s.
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
      requires: { command: 'test -d doc_web_interne/docs/node_modules', hint: 'install the documentation first: npm ci --prefix doc_web_interne/docs' },
    },
    {
      name: 'dependency-security-site', command: 'node --test scripts/dependency-security.test.mjs',
      env: { DEPENDENCY_SECURITY_PROJECT: 'site' },
      when: ['apps/site/package.json', 'apps/site/package-lock.json', 'apps/site/.npmrc', 'scripts/dependency-security*.mjs'],
      requires: { command: 'test -d apps/site/node_modules', hint: 'install the site first: npm ci --prefix apps/site' },
    },
    // Its Jest keeps two workers, so that contention does not eat async test deadlines.
    { name: 'meditation', command: MEDITATION_CHECKS, when: MEDITATION, requires: MEDITATION_DEPS },
    // Deno may update the linked supabase/functions/node_modules that lint resolves.
    { name: 'edge-functions', command: EDGE_CHECKS, when: EDGE, requires: DENO },
    // The two browser gates see the clean diff before the site build rewrites
    // tracked assets. Each run starts its own Metro on a free port and overlaps the
    // others within a worker budget that follows the machine's load (gateBudget and
    // gateLanes in tools/e2e/pr-gate.mjs). Web only. No model unless OPENAI_API_KEY
    // is set: the decision model then judges the parcours the zones leave out
    // (zones.mjs). A diff with no web zone exits 0. On master the diff is the merge.
    {
      name: 'parcours-touches',
      command: 'npm run test:e2e:parcours',
      ...PARCOURS_SCOPE,
      requires: { command: 'node tools/e2e/pr-gate.mjs probe parcours', hint: `a web app zone changed: ${BROWSER}` },
    },
    {
      name: 'smoke-journeys',
      command: 'npm run test:e2e:smoke',
      when: SMOKE_WHEN,
      requires: { command: 'node tools/e2e/pr-gate.mjs probe smoke', hint: `the Dreamer app or what serves it changed: ${BROWSER}` },
    },
    // After the checks above: docs:build rewrites the tracked data/site-manifest.json
    // that lint-scripts reads, and writes docs/.
    { name: 'site', command: 'npm run docs:build && npm run docs:check', when: SITE },

    // ---- On master only.
    { name: 'expo-dependencies', command: 'EXPO_OFFLINE=1 npm run dependencies:check', masterOnly: true },
    { name: 'testerarmy-tooling', command: 'npm run test:testerarmy:guards', masterOnly: true, requires: TESTERARMY },

    // ---- By hand, on a machine, before a release (doc_web_interne/docs/validation.md).
    {
      name: 'e2e-backend',
      // TI528 runs on the same stack once every journey passed: the only real-database
      // proof of cursor traversal, RLS on Storage, concurrent quota claims and leases.
      command: 'npm run test:e2e:backend -- --mail --qualify-ti528',
      byHand: true,
      requires: {
        command: 'node scripts/check-native-supabase-runtime.cjs',
        hint: 'native Supabase runtime, no Docker: needs Linux glibc>=2.35 (WSL2 on Windows) or macOS 14+ Apple silicon, the pinned CLI from `npm ci` and Chromium (`npm run test:testerarmy:browsers`)',
      },
    },
    // It drives the docs/ of the last docs:build.
    { name: 'testerarmy-site', command: 'npm run test:testerarmy:site', byHand: true, requires: TESTERARMY },
    { name: 'testerarmy-dreamer', command: DREAMER_PASSES, byHand: true, requires: TESTERARMY },
    { name: 'testerarmy-lucid', command: 'npm run test:testerarmy:lucid', byHand: true, requires: TESTERARMY },
    {
      name: 'testerarmy-meditation',
      command: 'npm run test:testerarmy:meditation',
      byHand: true,
      requires: { command: `${TESTERARMY.command} && ${MEDITATION_DEPS.command}`, hint: `${TESTERARMY.hint}; ${MEDITATION_DEPS.hint}` },
    },
    // The repros written by npm run test:bugbash:prerelease. Empty is a pass.
    { name: 'bugbash-repros', command: 'npm run test:bugbash:repros', byHand: true, requires: TESTERARMY },
  ],
};
