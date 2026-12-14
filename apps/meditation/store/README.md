# Noctalia Meditation — Store listing drafts

These drafts describe the [extension after v1](../../../specs/noctalia-meditation.md)
for **Noctalia Meditation** (`com.noctalia.meditation` on both platforms).
They remain local until a release is authorized. The v1 results apply only to
the builds tested at that time.

| App language | File | App Store Connect | Google Play Console |
| --- | --- | --- | --- |
| English | [en](en.json) | en-US | en-US |
| Français | [fr](fr.json) | fr-FR | fr-FR |
| Español | [es](es.json) | es-ES | es-ES |
| Deutsch | [de](de.json) | de-DE | de-DE |
| Italiano | [it](it.json) | it | it-IT |
| Português (Brasil) | [pt](pt.json) | pt-BR | pt-BR |

[Listing tests](../tests/release/storeListings.test.ts) cover locale files and field limits.
Run `npm test -- --runInBand tests/release/storeListings.test.ts` from
`apps/meditation`. The checks cover names and subtitles up to 30 characters,
keywords up to 100 UTF-8 bytes, promotional text up to 170 characters, short
descriptions up to 80, release notes up to 500 and descriptions up to 4,000.
For the first App Store version, omit What’s New. Google Play release notes belong
to the release. Keywords and promotional text are Apple-specific.

Google Play has no separate keyword or promotional-text field on the main listing. See [Apple's app information](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/), [Apple's platform version information](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/), [Google's listing instructions](https://support.google.com/googleplay/android-developer/answer/9859152), and [Google's release instructions](https://support.google.com/googleplay/android-developer/answer/9859348).

## Product scope for the drafts

- The [24 meditations](../content/sessions.ts) include 12 with timed text. Two
  five-minute bedtime stories are separate. [Optional narration](../hooks/useNarration.ts)
  uses a compatible system voice on request. Voice availability and network
  requirements depend on the device. Avoid claims of studio-recorded narration
  or guaranteed offline speech.
- [Three seven-day programs](../content/programs.ts) use existing meditations.
  One completed step counts per local calendar day. Pausing preserves progress.
- The [15 looping sounds](../content/worldSounds.ts) are bundled. Users can
  mix two sounds and set a free meditation timer from 1 to 60 minutes.
  [Slow changes in volume](../lib/audio.ts) apply to sessions of at least 10 minutes.

## Before submission

- Use the [privacy worksheet](privacy.md) and verify it against the final signed binaries. Confirm that all six public policies cover program progress and optional speech. Test the text fallback when no compatible system voice is available.
- The current release profile leaves sales and subscriptions off. If one-time world purchases are enabled before release, update the store text, all six privacy-policy sections and both disclosure forms before submission. Qualify purchase, entitlement and restore on both stores.
- Supply final screenshots and complete the store-specific review, age rating and compliance forms for the actual candidate. Native build numbers remain managed by EAS remote auto-increment; verify them against both store records when a build is authorized.
