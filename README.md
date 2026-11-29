# Noctalia

Noctalia is an AI-powered dream journal app for capturing, interpreting, and exploring dreams.

- Website: https://noctalia.app
- Google Play: https://play.google.com/store/apps/details?id=com.tanuki75.noctalia
- Contact: contact@noctalia.app

For development, start with the [repository task index](doc_web_interne/docs/README.md)
and the [command catalog](scripts/README.md).

## Where things are

[GLOSSARY.md](GLOSSARY.md) names the three apps (Dreamer, Lucid, Meditation);
[repository layout](doc_web_interne/docs/repository-layout.md) gives the detail.

| Folder | What it holds |
| --- | --- |
| `app/` | Dreamer's screens, one file per route (Expo Router). |
| `apps/` | Each app's own code: `dreamer/`, `lucid/`, `meditation/` (a separate package), and `site/` (the website's build tools). |
| `shared/` | Code that at least two apps use: sign-in, storage, network, design, translations. |
| `supabase/` | The backend: server functions and database migrations ([guide](supabase/README.md)). |
| `assets/` | App icons, images, fonts and sounds. |
| `widgets/`, `app-intents/`, `plugins/` | Home screen widgets, Siri shortcuts, and the Expo config plugins that adjust the native projects. |
| `docs-src/`, `data/` | The website's source pages, and the symbol and guide catalogs that the website and the app read. |
| `scripts/` | Build, check, release and publishing commands, the agent session setup and the desktop run script ([index by domain](scripts/README.md#script-files-by-domain)). |
| `tools/` | The end-to-end test runner (`e2e/`), the local backend (`dev-local/`), the Expo agent CLI and patched copies of a few npm packages. |
| `tests/` | Shared test setup and stubs, and tests that span several folders or both apps (`app-routes/` keeps the reset-password route test of Dreamer and Lucid). Dreamer's route tests are in `apps/dreamer/tests/routes/`. |
| `doc_web_interne/docs/` | Guides and runbooks; start with the [task index](doc_web_interne/docs/README.md). |
| `specs/`, `marketing/` | Product specifications and decision records (ADRs); dated SEO and store-listing reports. |
| `release/`, `fastlane/`, `patches/`, `public/` | Mobile version pins and the app identity matrix (`release/identity/`: bundle ids, URL schemes, hosts) that tests check, iOS build lanes, fixes applied to npm packages, and files the web app serves as they are. |

## What It Does

Noctalia helps people record dreams by voice or text, then turns those entries into structured dream insights:

- Automatic dream transcription
- AI-guided dream interpretation
- Recurring symbols and dominant themes
- Dream type and emotion tracking
- Generated image for each dream entry
- Guided reflection for follow-up questions
- Dream symbol dictionary
- Lucid dreaming rituals and recall habits

The app is available in English, French, Spanish, German, Italian, and Portuguese.

## Positioning

Noctalia is designed for dream journaling, sleep reflection, personal development, and lucid dreaming practice. It is not a medical or diagnostic product.

## Privacy

Voice recordings are used for transcription and are not stored. Journal data is hosted securely in the European Union.

## Development

See [AGENTS.md](AGENTS.md) for repository conventions and the
[proportional validation guide](doc_web_interne/docs/validation-proportionnee.md)
for choosing tests and reviews according to the change.
