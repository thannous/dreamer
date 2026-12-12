# Native qualification matrix

Billing's local verdicts are in the iOS billing report (Git history) and the Android billing report (Git history).
Earlier campaigns retain the immutable run manifest identified in the
retrospective delivery report (Git history). This matrix describes source selection and invariants, not a pass count.
Use the selected platform’s `list` command for current counts. The table links
to executable assertions for each profile.

| Product | Profile or option | Journeys | Scope |
| --- | --- | --- | --- |
| Dreamer | Android `production-apk` | [Onboarding, journal, settings and offer](tests/dreamer.mobile.e2e.ts) | Offline UI |
| Dreamer | `mock-persistent` | [Stories](tests/dreamer.mobile.e2e.ts), [billing](tests/dreamer.billing.mobile.e2e.ts), [collection](tests/dreamer.collection.mobile.e2e.ts) | Synthetic auth, purchases and receipts |
| Dreamer | `mock-persistent`, `EXPO_PUBLIC_MOCK_CATEGORIZATION_DELAY_MS=30000` | [Pending edits](tests/dreamer.categorization.mobile.e2e.ts) | Draft continuity under a simulated delay |
| Dreamer | `local-backend` | [Voice, sync and recovery](native-journeys.md) | Local services and recorded speech |
| Lucid | `lucid-mock`, signed on iOS | [Plans, exercises and recovery](tests/lucid.mobile.e2e.ts) | Local storage and mock services |
| Meditation | `meditation-local` | [Playback, breathing and favourites](tests/meditation.mobile.e2e.ts) | Bundled audio |
| All | `E2E_PERSONAS=1` with [matching profile](persona-contract.mjs) | [Dreamer](tests/dreamer-personas.mobile.e2e.ts), [Lucid](tests/lucid-personas.mobile.e2e.ts), [Meditation](tests/meditation-personas.mobile.e2e.ts) | Opt-in model calls and deterministic UI checks |

A skipped platform or profile remains unqualified. Preserve historical results
when product expectations change. Real providers, purchases, pixel review and
physical timing require their own scope and evidence.

## Target and build prerequisites

Inventory is read-only (`adb devices -l`, `xcrun devicectl list devices --timeout 10`).
It grants no authority to install, erase or take a private phone. The
[automatic reservation](README.md#automatic-simlock-reservation) can lease an
enrolled Android fleet phone. For virtual targets only, set `E2E_SIMLOCK_PHYSICAL=never`.

Use an isolated native project and the [Release runner](README.md#native-release-provenance-and-diagnostic-handoff).
The [diagnostic policy](GUARD-FAILURE-MODEL.md) preserves investigation results
when installation cannot be verified.
