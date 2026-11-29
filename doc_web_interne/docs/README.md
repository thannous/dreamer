# Repository task index

Start here to locate the implementation and current operational guide for a task.
[AGENTS.md](../../AGENTS.md) defines the repository rules; [package.json](../../package.json)
is the command source of truth. Run `mise exec -- npm run scripts:list` for the current
catalog, or add `-- --json` for structured output. Read [the script guide](../../scripts/README.md)
for prerequisites and side effects. [Repository layout](repository-layout.md) maps
source assets, generated files, private QA and historical evidence;
[repository operations](repository-operations.md) holds detailed runtime and publication procedures.

## Implementation entry points

| Task | Screen or entry point | Logic and supporting guide |
| --- | --- | --- |
| Capture and save | [CaptureScreen.tsx](../../apps/dreamer/features/capture/CaptureScreen.tsx), route [recording.tsx](../../app/recording.tsx) | [`apps/dreamer/features/capture/`](../../apps/dreamer/features/capture/): `ui/` (the screen's components), `draft/` (the draft, its persistence and progress), `conversation/` (the follow-up questions), `recall/` (the questions to remember more, on the journal detail screen), `draftStorage/`; `useCaptureSave` / `useCaptureReviewPreparation` bind the independent operations in `save.ts` and `reviewPreparation.ts`. |
| Journal, filters and storage | [JournalListScreen.tsx](../../apps/dreamer/features/journal/JournalListScreen.tsx), route [journal.tsx](<../../app/(tabs)/journal.tsx>) | `apps/dreamer/features/journal/useDreamJournal.ts`, `apps/dreamer/features/journal/useDreamPersistence.ts`, `apps/dreamer/features/journal/remote/useRemoteJournalList.ts`, `apps/dreamer/features/journal/storage/`, `apps/dreamer/features/journal/filters.ts` and `filterLink.ts`; `apps/dreamer/features/journal/media/` (image references, disk cache, `useDreamMedia`) |
| Dream detail and reading | [JournalDetailScreen.tsx](../../apps/dreamer/features/journal/JournalDetailScreen.tsx), route [dream detail](<../../app/journal/[id].tsx>) | `apps/dreamer/features/journal/ui/` (the journal list, filters and the dream page's book components), `story/` (the dream page's story, seal and painting), `share/` (the share card and sheet), `symbols/` (the symbols of one dream), `apps/dreamer/features/analysis/` (the reading modal, the analysis requests and job polling, the freshness check, the preview); `apps/dreamer/features/journal/analysis.ts` owns recovery decisions and result merging, called by `apps/dreamer/features/journal/useDreamJournal.ts`; [appearance guide](../../apps/dreamer/features/journal/ui/README.md). |
| Reflection and chat | [DreamChatScreen.tsx](../../apps/dreamer/features/chat/DreamChatScreen.tsx), route [dream chat](<../../app/dream-chat/[id].tsx>) | [`apps/dreamer/features/chat/`](../../apps/dreamer/features/chat/): `ui/` (the message list and composer), `ChatContext.tsx`; `useDreamChatSend.ts` binds the send transaction in `send.ts`. |
| Badge collection | [CollectionScreen.tsx](../../apps/dreamer/features/badges/CollectionScreen.tsx), route [collection.tsx](../../app/collection.tsx) | [`apps/dreamer/features/badges/`](../../apps/dreamer/features/badges/) ([counting rules](../../apps/dreamer/features/badges/README.md)): `catalog.ts`, `ledger.ts`, `ledgerStore.ts`, the cards; artwork in `assets/images/badges/` |
| Settings and account controls | [settings.tsx](../../app/settings.tsx) | `apps/dreamer/features/settings/QuickSettingsProvider.tsx`, `apps/dreamer/features/settings/QuickSettingsContext.tsx` |
| Password recovery | [reset screen](../../shared/auth/ui/ResetPasswordScreen.tsx) | `shared/network/supabase.ts`, `shared/auth/auth.web.ts`; [recovery rollout](password-recovery-rollout.md) |
| Quotas and subscription | [useQuota.ts](../../apps/dreamer/features/quota/useQuota.ts) | `apps/dreamer/features/quota/`, `shared/subscription/useSubscription.ts`, `apps/dreamer/features/paywall/`; [billing QA](revenuecat-qa-workflow.md) |
| Mock fixtures and service modes | [mock fixture guide](../../apps/dreamer/core/mock-data/README.md) | `apps/dreamer/features/journal/storage/mock.ts`, `shared/storage/mockDeviceStore.ts`, `apps/dreamer/core/mock-data/`, `apps/dreamer/core/mock-data/mockDataset.ts`, `scripts/expo-safe-runner.js`; start mock mode with `start:mock` ([mock mode guide](mock-mode.md)) |
| Backend contracts and jobs | [architecture index](architecture/README.md) | `supabase/functions/`, `supabase/migrations/`; [backend guide](../../supabase/README.md), [backend E2E](e2e-backend-qualification.md) |
| Theme and motion | [brand token contract](architecture/NOCTALIA-BRAND-TOKEN-CONTRACT.md) | `shared/design/noctaliaPalette.ts`, `shared/ui/motion/`; follow AGENTS styling and motion rules |
| Marketing pages and symbols | [site source guide](../../docs-src/README.md) | `docs-src/`, `data/`, `scripts/lib/`; [site tooling package](../../apps/site/README.md). `docs/` is generated output. |

Lucid is its own app under `apps/lucid/` and shares the root package: its screens
live only under its own Expo Router root, `apps/lucid/app/` (`apps/lucid/app/lucid/`),
with its domain in `apps/lucid/core/` and one folder per tool in `apps/lucid/features/`.
Dreamer's `app/` does not
bundle them; its lucid ritual opens the Lucid app. See [the Lucid specification](../../specs/noctalia-lucid-trainer.md)
and `app.config.ts`. Meditation has its own package, lockfile and
[local instructions](../../apps/meditation/AGENTS.md) under `apps/meditation/`.

## Current operational guides

| Work | Start here | Command or prerequisite |
| --- | --- | --- |
| Suivi des 240 symboles dans les six langues et passation images/animations | [Tableau Excel, CSV et handoff](suivi-symboles/README.md) | Exports du registre Atlas ; distinguer intégration, QA actuelle, historique et publication. |
| Repository sources, local configuration and QA artifacts | [Repository layout and hygiene](repository-layout.md) | `node scripts/check-repository-hygiene.cjs` checks tracked paths; it is not a secret scanner. |
| Runtime, native preparation and guarded production publication | [Repository operations](repository-operations.md) | Detailed procedures and specialist links; AGENTS retains authority and approval boundaries. |
| Write or rewrite site articles, symbols and guides | [Editorial charter](charte-editoriale.md) | Voice, sourcing, typography and SEO guardrails; then `docs:build` and `docs:check`. |
| Generate symbol illustrations, add an Atlas entry or maintain its motion | [Living illustrations guideline](symbol-atlas-guidelines.md) | Approved Tiger/six-symbol direction, shared configuration, source archive and desktop/mobile evidence. |
| Understand the test policy and choose checks | [Proportional validation](validation-proportionnee.md#la-politique-en-pratique) | Risk-based checks, user journeys, pre-push and release gates, evidence and limits; the guide also covers compatible tool changes and proof reuse. |
| Web and native user journeys | [E2E guide](../../tools/e2e/CAMPAIGN.md) | `test:e2e:web`, `test:testerarmy:mobile -- <product> <android\|ios>`; the guide distinguishes simulated services and native requirements. |
| Test a mobile release candidate without a phone | [Tests sur simulateurs](tests-simulateurs.md) | On the Mac mini, `mise exec -- npm run release:simulators -- --ref <commit>`: Release builds for the iOS Simulator and the Android emulator, the mock-account user journeys by default (`--suites all` adds the production configuration and the local server), one report; a phone only for App Attest, real purchases, Store install, microphone and feel. |
| Real iPhone Sandbox billing and reuse | [iOS Sandbox preparation and retrospective](revenuecat-qa-workflow.md#ios-physique--réutiliser-la-préparation-sandbox) | Reuse the validated tester, signed driver and private profile; separate physical Apple confirmation from exact e2e continuation. |
| Live iPhone UI edits and local IPA delivery | [iPhone, Fast Refresh and Tailscale](ios-local-tailscale-ota.md) | Native Debug + `start:mock -- --dev-client --lan --port 8086` for live edits; `ios:local:build` for Release IPA validation. |
| Fastlane for Noctalia iOS | [Fastlane commands](../../fastlane/README.md) | `bundle exec fastlane ios check`, local IPA build and explicit TestFlight submission using the guarded repository launchers. |
| Daily work on a local backend (guest and signed in) | [Local development backend](repository-operations.md#local-development-backend) | `node tools/dev-local/dev-local.mjs`, then Metro with `--profile outputs/dev-local/expo.env`; `node tools/dev-local/check.mjs` proves it. Fixed AI answers, no production. |
| Real local backend, recovery and isolation | [Backend qualification](e2e-backend-qualification.md) | `test:e2e:backend -- --qualify-ti528` runs the browser and TI528 cases on the native Supabase runtime (no Docker) on supported hosts; Chromium required. |
| Mobile version preparation, build and submission | [Mobile release guide](MOBILE_VERSIONING.md) | `release:plan`, `release:prepare`, `release:check`, `release:build`, `mobile-release.js update`; build, submission and over-the-air updates require their existing authorization. |
| EAS build counter mirrors | [Version synchronization](mobile-build-version-sync.md) | `release:versions:sync` writes local mirrors; `release:versions:check` verifies them. |
| Play candidate qualification | [Android release checklist](android-release-checklist.md) | Read the candidate's actual Play/build metadata; old store snapshots are historical evidence. |
| Local Android build prerequisites | [Android tooling](../../scripts/README.md#local-android-prerequisites) | Java 17, Android SDK, local dependencies; requested native QA includes necessary isolated generation. `android:release:local -- --help` explains prebuild and install options. |
| Android performance measurement | [Performance protocol](../../scripts/android/README-performance.md) | Pilot first, use the device lock and identify the installed binary. |
| TalkBack qualification | [Motorola protocol](qualification-talkback.md) | Pilot the measurement method and restore device settings. |
| Delivery rule | [Common delivery rule](regle-commune-livraison.md) | Four-line common rule; [local checks and current CI](repository-operations.md#local-validation-and-ci) explain repository-specific execution. |
| Test login | [Shared test login](test-login.md) | Guard (production refused, allowlisted test projects only), env names, premium mechanism and owner steps. Seed, API login and Playwright storageState for the persistent `e2e` branch (a TesterArmy native sign-in journey will be written once the branch exists); owner dashboard steps. |
| Local validation and manual benchmark | [CircleCI guide](circleci-migration.md) | `verify-local.config.mjs` owns all validation. CircleCI runs only the E2E/Chromium installation benchmark: manual/API trigger plus `run_e2e_benchmark=true`. Local rerun: `npm run test:testerarmy:benchmark`. |

## Find files before reading them

Use the task table before searching the whole repository. Discover candidate files
with `rg --files` or `rg -l`, then read the relevant section. Verify a file exists
before guessing a renamed component. Keep generated output and dependencies out
of source searches.

```sh
# Locate chat and settings implementations without guessing their filenames.
rg --files apps/dreamer/features/chat apps/dreamer/features/settings
# Find active release guidance and runners.
rg -l 'release:build|runtimeVersion' scripts/mobile-release.js doc_web_interne/docs/MOBILE_VERSIONING.md app.config.ts
# OTA is a whole word; an unbounded substring also matches quota.
rg -l -i '\bOTA\b|EAS Update|tailscale' scripts doc_web_interne/docs --glob '*.md' --glob '*.js' --glob '*.cjs' --glob '!**/qa/**' --glob '!**/archive/**'
```

The last example looks for operational guidance. The dated QA reports that lived
under `qa/` were removed from the tree on 2026-11-09; read them with
`git show 50df895:doc_web_interne/docs/qa/<file>` when investigating a previous
qualification. What code still reads stays there: the evidence receipts and the
archive named by `docs-src/config/symbol-rollout.json` (the repository hygiene check
refuses their removal) and the results file of the reflection evaluation. Reusable instructions belong in the guides above; new durable redacted
evidence belongs under `qa/` or its existing work-package location. Archive scripts remain under `scripts/archive/`. A historical pass,
version, account or store snapshot must be refreshed before a current-state claim.

## Optional machine resources

Local settings and installed skills are private machine resources, described in
[repository layout](repository-layout.md#local-configuration-and-secrets).
Use the [runtime procedure](repository-operations.md#runtime-and-prerequisites)
and, for requested Higgsfield work, the [media procedure](repository-operations.md#requested-media).
A missing required resource is reported before submission; it does not block
independent local preparation.
