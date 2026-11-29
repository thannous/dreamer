# Repository layout and artifact hygiene

[AGENTS.md](../../AGENTS.md) defines authority and safety. The
[task index](README.md) locates current implementations and procedures. This map
uses existing directories; it does not move historical evidence or grant permission
to delete personal data, generated work or old reports.

## Active applications and shared source

| Area | Source of truth |
| --- | --- |
| Dreamer | `app/` holds the Expo Router routes; a route renders its screen from its feature (`features/<feature>/<Name>Screen.tsx`), the tabs layout renders `core/navigation/TabLayout.tsx`, and the root `_layout.tsx` re-exports Dreamer's composition root, `core/ui/DreamerRootLayout.tsx`, keeping only its `unstable_settings`; the three routes under 300 lines (`(tabs)/explore.tsx`, `settings.tsx`, `dream-categories/[id].tsx`) were left out of the thinning and still hold their screen. Its own code moves, module by module, to `apps/dreamer/` (`core/`, `features/<feature>/`), in the shape of `apps/lucid/`; there so far: in `core/` its preferences, notifications (`notifications/`: the port, the reminder contract and routes, engagement reminders and opt-in, dream import from a reply or Siri, and their hosts), speech engine, the dream model every feature reads (`dream/`: identity, route, labels, themes, emotions, facets, naming, personal notes, quote, images, streaks, full moon), its own UI building blocks (`ui/`: screen header, toast, Markdown text, glass card, search bar, What's New modal), its navigation shell (`navigation/`), its web-only analytics shims and browser alert (`web/`), its cross-feature services (`lib/`: locale and dates, sorting, text preview, external store, API session, store review, contact, runtime identity, product bootstrap, app config, activation analytics, AI consent, ritual date keys; `hooks/`: locale formatting, keyboard, network and web focus), the AI consent modal, the signature sounds, the mock fixtures, demo dream art and mock dataset switch (`mock-data/`), the QA labs and local-backend helpers (`qa/`) and the analysis activity context, and in `features/` the AI analysis service and, beside it, the analysis requests, job polling, freshness check, preview and reading modal (`analysis/`, `analysis/ai/`), the capture screen's components, its draft, conversation, review and save logic and the recall assistant of the journal detail screen (`capture/`), the onboarding's feature stories, its state machine and its context (`onboarding/`), the dream guides and their reading progress (`guides/`), the badge collection (`badges/`), the dream chat (`chat/`), the moon letter and weekly recap (`recap/`), the rituals and their picker (`ritual/`), the home screen's cards and today state (`home/`), the symbol dictionary, its content, atlas and illustration loaders and its screens' components (`symbols/`, `symbols/ui/`), the home screen widgets' data and native bridge (`widgets/`; the native widget layouts stay in the root `widgets/` folder), the Dreamer-only sleep sounds screen, its ambience scenes, timer ring and preferences (`sleep-sounds/`), the Trends screen's model, sky, week constellations and components (`trends/`), the settings screen's sections, controllers, quick settings provider and context and the guest account row (`settings/`), the paywall, the quotas and their limits and the Journal's storage, sync, filters, dream images, its list, filter and dream page components and the dream page's story, share and symbol components (`journal/`: `sync/`, `remote/`, `storage/`, `media/`, `ui/`, `story/`, `share/`, `symbols/`, with `DreamsContext.tsx` as its interface). `apps/dreamer/tests/routes/` holds the tests of Dreamer's routes: they cannot live under `app/`, where Expo Router treats every file as a route. The root `components/`, `hooks/`, `context/`, `lib/`, `services/`, `constants/` and `mock-data/` folders are gone: their modules moved to `apps/dreamer/` or `shared/`, and the hygiene check below refuses a new file there ([ADR-003](../../specs/adr-003-trois-apps-et-code-partage.md)). |
| Shared code | `shared/`, by domain (`shared/storage/`: the device key-value store both apps persist to, its key names and the preferences they both keep; `shared/sleep-sounds/`: the sleep sounds both apps play, their copy, file cache and player; `shared/network/`: the API configuration, HTTP client, network policy, error classification, circuit breaker and Supabase client; `shared/analytics/`: the analytics facade and product analytics with its queue and guest session; `shared/i18n/`: the translator, the language preference and its context, with the six catalogs in `locales/`; `shared/auth/`: the sign-in session both apps use (Supabase and mock sign-in, Apple sign-in, guest session, device fingerprint, Turnstile, return intent and its hook, account deletion and `AuthContext`, and in `ui/` the sign-in UI: email card, Apple and Google buttons, email verification banner, dialog and icon, sign-in sheet, callback and reset-password screens); `shared/subscription/`: Plus access, the store and the silent guest account). It imports no app ([ADR-003](../../specs/adr-003-trois-apps-et-code-partage.md)). |
| Lucid | `apps/lucid/`, inside the root package (no `package.json` of its own): `app/` is its Router root (`app/lucid/` keeps the `/lucid` URLs), `core/` its shared domain, services, context, hooks, UI and theme, `features/<tool>/` one folder per tool, `tests/routes/` its screen tests. Dreamer code imports nothing from it except the exceptions listed in `scripts/check-monorepo-boundaries.js`; [scope and wellbeing safeguards](../../specs/noctalia-lucid-trainer.md). Dreamer's ritual opens this app. |
| Meditation | Separate `apps/meditation/` package and lockfile; read its [local AGENTS.md](../../apps/meditation/AGENTS.md). |
| Backend | `supabase/functions/` (including shared subscription rules under `api/lib/`), tracked migrations and database contract; [architecture index](architecture/README.md). |
| Site | Editable `docs-src/`, canonical `data/` catalogs and generator code in `scripts/`; [source guide](../../docs-src/README.md). |
| Tests/tooling | `tests/`, colocated `__tests__/`, `tools/e2e/`, root scripts and app-local tests; use their existing package commands. |
| Release metadata | `release/mobile-versions.json`, the version pins that `app.config.ts` and `scripts/mobile-release.js` read, and `release/identity/`, the app identity matrix (bundle ids, URL schemes, hosts per app and environment) that the tests in `tests/identity/` check the app configuration against. |

Product assets under `assets/`, app-local assets and `docs-src/static/` are source
inputs when the app/configuration or site generator consumes them. A PNG, audio
file or generated-looking filename does not establish obsolescence. Prove its
consumer graph, including routes, platform variants, dynamic imports and build
configuration, before removing it. Canonical symbol catalogs live in `data/`;
the site build copies them into `docs/data/`. Edit the catalog source.

## Generated and local output

`docs/` is ignored generated site output. Rebuild it from `docs-src/`; never hand-edit
or commit it. Other local build outputs include `dist/`, `web-build/`, Expo/native
build state, caches, coverage and tool output. Use the existing ignored location
and runner lifecycle rather than a new tracked scratch directory.

`ios/` and `android/` are local generated native projects in the managed workflow.
Requested native work may generate them only in its owned isolated worktree after
SDK/profile checks; preserve the primary checkout and other tasks' projects.
A generated directory can still contain personal or task-owned work: this layout
is not cleanup authorization.

## Private QA and durable evidence

Raw local runs, account-specific captures, machine receipts and temporary logs
belong in ignored `test-results/` or the existing ignored runner locations such
as `tools/e2e/.e2e/`. Keep personal data, credentials and private formative feedback
out of Git. Keep the exact build/source identity, verdict, useful failure artifact
and rerun command in one canonical result; link it rather than copying complete
media archives or rehashing unchanged evidence for each handoff.

A reusable runbook belongs under `doc_web_interne/docs/` or the relevant source
package. Durable redacted QA summaries and deliberately selected supporting
artifacts may be tracked under `doc_web_interne/docs/qa/` or an existing work-package
location. Review them for private content first. Record date, source/build,
environment, command, result and limits; a historical pass is not current proof.

`outputs/`, `screenshots/` and `tmp-stage/` hold local output only and nothing
under them is tracked: the historical records they carried, the dated reports of
`doc_web_interne/docs/qa/` and several superseded root documents were removed on
2026-11-09 at the owner's request and remain in Git history (last present in
commit `50df895`). The files under `qa/` that code reads were kept: the evidence
receipts and archive named by `docs-src/config/symbol-rollout.json`, without which
`symbols:rollout` reads every recorded stage as `evidence-missing`, and the results
file of the reflection evaluation. New durable redacted evidence uses the documentation locations
above. Elsewhere, age alone does not justify deletion.

## Local configuration and secrets

Do not track `.env`, `.env*.local`, `CLAUDE.local.md`, `settings.local.json`, auth
sessions or private credentials. Existing ignored machine settings and skill
installations remain local. Do not introduce a portable example unless there is
a concrete shared need and it contains only placeholders or nonsecret defaults.
Tracked runtime profiles such as `.env.mock` and purposeful `.env*.example` files
are source configuration; their values must be safe to expose. Every
`EXPO_PUBLIC_*` value reaches the client bundle.

An optional `.codex/environments/environment.toml` may delegate desktop Run to
`scripts/build_and_run.sh`; it is not distributed. Agent skills under hidden machine
directories are also local resources. See
[runtime procedures](repository-operations.md#runtime-and-prerequisites) and
[requested media](repository-operations.md#requested-media) for their use.

## Check the tracked paths

From the repository root:

```sh
node scripts/check-repository-hygiene.cjs
node --test scripts/check-repository-hygiene.test.cjs
```

The check inspects Git-index paths, with no exception list. It refuses local
settings and generated, temporary or raw QA output in tracked locations while
allowing product sources and durable redacted documentation evidence. It also
refuses an evidence file or archive that `docs-src/config/symbol-rollout.json`
names and Git no longer tracks, and any file under a retired root source folder
(`components/`, `constants/`, `context/`, `hooks/`, `lib/`, `mock-data/`, `services/`),
which the lint, Jest, e2e zone, boundary and security lists no longer scan. It does
not inspect file contents or replace secret scanning and a privacy review. Keep
existing publication allowlists and runner guards in force.
