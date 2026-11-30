# Glossary

Domain names used in code, folders and docs. Product scope lives in [specs/](specs/);
repository rules in [AGENTS.md](AGENTS.md).

## Apps

Noctalia is the publisher brand. It ships three apps at the same level; their
responsibilities are in the [brand contract](specs/noctalia-brand-contract.md).

| Term | Meaning | Where |
| --- | --- | --- |
| **Dreamer** | The dream journal app, also called the Journal or Noctalia. Capture, journal, analysis and symbols. | Root package: `app/` (routes), `apps/dreamer/` (its own code); what it shares with Lucid is in `shared/`. |
| **Lucid** (Lucid Trainer) | The lucid-dreaming practice app. Shares the root package and build with Dreamer, selected by `NOCTALIA_APP_VARIANT=lucid`. | `apps/lucid/` ([spec](specs/noctalia-lucid-trainer.md)). |
| **Meditation** | The meditation app. Its own package and lockfile. | `apps/meditation/` ([local guide](apps/meditation/AGENTS.md)). |

## Inside Dreamer

| Term | Meaning |
| --- | --- |
| **Journal module** | `apps/dreamer/features/journal/`: the dreams on the device and their sync. `DreamsContext.tsx` is its interface; `sync/` holds the offline queue and its replay, `remote/` what talks to the backend, `storage/` what stays on the device, `media/` the dream images (upload, stored references, disk cache, `useDreamMedia`); `ui/` holds the journal list, its filters and the dream page's book components; `story/`, `share/` and `symbols/` hold the dream page's story, its share card and the symbols of one dream. `JournalDetailScreen.tsx` is the dream page and `JournalListScreen.tsx` the journal tab; the route files `app/journal/[id].tsx` and `app/(tabs)/journal.tsx` only render them. Lucid's bundle holds none of it: `scripts/check-monorepo-boundaries.js` follows every import from `apps/lucid/` and from the shared entry `index.ts`. |
| **Capture module** | `apps/dreamer/features/capture/`: noting a dream on the `/recording` screen. `ui/` holds the screen's components, `draft/` the draft being written and its persistence, `conversation/` the follow-up questions, `recall/` the assistant that asks questions to remember more on the journal detail screen, `draftStorage/` the saved draft on the device; `reviewPreparation.ts` and `save.ts` prepare and save the dream. `CaptureScreen.tsx` is the screen; the route file `app/recording.tsx` only renders it. |

## Inside Lucid

| Term | Meaning |
| --- | --- |
| **Lucid core** | `apps/lucid/core/`: what every Lucid screen shares. `lib/` holds the pure domain (model, progression, reminders, content), `services/` storage, sync, notifications and exports, plus `context/`, `hooks/`, `ui/` and `theme.ts`. |
| **Lucid tool** | One self-contained practice tool with its own folder in `apps/lucid/features/<tool>/`: a pure `model.ts`, its `storage.ts`, its hooks and tests. Tools: dream atlas, dream rehearsal, SSILD lab, stabilization lab, morning voice, journal import, HealthKit. |
| **Lucid routes** | `apps/lucid/app/`, Lucid's own Expo Router root. Screens sit under `app/lucid/` so their URLs keep the `/lucid` prefix. |
| **Experiment** | One Lucid practice record (`LucidExperiment` in `core/lib/model.ts`). |
| **Observation** | The readable view of an experiment that has recall text, notes or a local voice note (`core/lib/observations.ts`). Dream signs, the atlas and rehearsal train on observations; Lucid never reads Journal dreams directly ([ADR-002](specs/adr-002-interapp-authorization.md)). |

## Shared runtime

| Term | Meaning |
| --- | --- |
| **Shared code** | `shared/`, by domain: what at least two apps use. It imports no app ([ADR-003](specs/adr-003-trois-apps-et-code-partage.md)). |
| **Subscription** | `shared/subscription/`: whether the user has Plus, and buying or restoring it. Both apps use it. `store/` is the access to the store (RevenueCat for real, a simulated store in mock mode). Dream quotas are not part of it: they are Dreamer's. |
| **Device store** | `shared/storage/deviceStore.ts`: the one storage engine (SQLite key-value on native, IndexedDB on the web) behind preferences and the Journal. Its key names never change. |
| **Key-value storage** | `shared/storage/keyValueStorage.ts`: the device key-value store (SQLite on native, AsyncStorage on web) that Dreamer and Lucid both use. |
