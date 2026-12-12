# Noctalia Meditation — Store kit 1.0.0

Copy the localized text to the **Noctalia Meditation** records (`com.noctalia.meditation` on both platforms), not to the Noctalia or Lucid records. This kit does not upload metadata, launch a build, or submit the app.

| App language | File | App Store Connect | Google Play Console |
| --- | --- | --- | --- |
| English | [en](en.json) | en-US | en-US |
| Français | [fr](fr.json) | fr-FR | fr-FR |
| Español | [es](es.json) | es-ES | es-ES |
| Deutsch | [de](de.json) | de-DE | de-DE |
| Italiano | [it](it.json) | it | it-IT |
| Português (Brasil) | [pt](pt.json) | pt-BR | pt-BR |

[Listing tests](../tests/release/storeListings.test.ts) cover locale files and field limits.
For the first App Store version, omit What’s New. Google Play release notes belong
to the release. Keywords and promotional text are Apple-specific.

Google Play has no separate keyword or promotional-text field on the main listing. See [Apple's app information](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/), [Apple's platform version information](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/), [Google's listing instructions](https://support.google.com/googleplay/android-developer/answer/9859152), and [Google's release instructions](https://support.google.com/googleplay/android-developer/answer/9859348).

## Before submission

- Use the [privacy worksheet](privacy.md) and verify it against the final signed binaries and existing public policies.
- The current release profile leaves sales off. If one-time world purchases are enabled before release, update the store text, all six privacy-policy sections and both disclosure forms before submission. Qualify purchase, entitlement and restore on both stores. There are no subscriptions; audio remains free and bundled.
- Supply final screenshots and complete the store-specific review, age rating and compliance forms for the actual candidate. Native build numbers remain managed by EAS remote auto-increment; verify them against both store records when a build is authorized.
