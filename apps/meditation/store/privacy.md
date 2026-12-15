# Privacy worksheet — Noctalia Meditation

The draft answers below assume the [production profile](../eas.json) with
accounts, subscriptions and mock mode disabled. World sales are mock-only
in [worldSales.ts](../constants/worldSales.ts). All worlds are free in this
configuration.

**Hold the declarations for review.** The extension after v1 adds program
tracking and expands optional speech beyond breathing cues. Verify the signed
candidate, system speech services and public policies before using the draft
answers. This worksheet records no submission or release approval.

## App Store Connect → App Privacy

- **Do you or your third-party partners collect data from this app? No.** Proposed label: **Data Not Collected**.
- **Data used to track you: None.** No ad or tracking integration is used by Meditation. No data types or purposes to select.

## Google Play Console → App content → Data safety

- **Does your app collect or share any of the required user data types? No.** Proposed display: **No data collected** and **No data shared with third parties**.
- With that answer, do not select any collected/shared types. Encryption in transit and server deletion are not applicable to local-only app data; there is no account creation or account-deletion URL to report. Users may still erase their local data in **Settings → Your profile → Erase my data**.

## Evidence and boundaries

| Feature / SDK | Behavior relevant to the declarations |
| --- | --- |
| Practice, preferences and local profile | [AsyncStorage](../services/storageService.ts) stores practice history, saved sessions, progress, goals, preferences and profile data on-device. [Profile settings](../app/settings/account.tsx) accept an optional photo from the system picker and store its local URI. Reset clears app storage and attempts to cancel scheduled reminders. There is no app account, cloud sync or application backend in this profile. OS backups, if enabled by the user/platform, are separate from app collection. |
| Seven-day programs | [Program tracking](../lib/programs.ts) stores the active program, start or resume date, dates of completed steps and references to existing listens under the local `programs` key. These references prevent earlier listens from earning new days. [Reset](../services/storageService.ts) clears the key and [in-memory state](../hooks/usePrograms.ts). |
| Reminders | [Expo Notifications](../services/notificationServiceReal.ts) schedules notifications locally. No app code registers for or sends push tokens. |
| Ambient sound and timer | The [15 bundled loops](../content/worldSounds.ts), two-layer mix and [slow volume changes](../lib/audio.ts) use local audio. The timer supports 1 to 60 minutes. [The Expo config](../app.json) disables audio recording and camera permissions for the relevant plugins. |
| Optional speech | [Breathing cues](../lib/breathGuidance.ts), timed prompts for 12 of the 24 meditations and [two five-minute stories](../content/narration.ts) use authored text. On request the [speech reader](../lib/narration.ts) passes text and voice settings to system text-to-speech. It does not pass microphone input, the profile or the practice log. Voice selection skips voices identified as online-only. The engine may still need a network connection. Text remains available without speech. |
| Purchases | World offers and receipt handling use [RevenueCat](../services/worldPurchaseServiceReal.ts) only when reached. [The world provider](../context/WorldPurchaseContext.tsx) skips startup configuration with sales off; free worlds expose no purchase or restore action. [The subscription provider](../context/SubscriptionContext.tsx) also skips SDK initialization when subscriptions are off. The installed SDK and Android Billing permission alone do not establish collection. |
| Browser and support | [Legal and support links](../constants/legalLinks.ts) and the optional link to Noctalia open an external browser, another app or the user's email client. No Meditation practice or profile data is attached. Separately, the website has its own privacy disclosures and a support email can contain information the user chooses to send. |

## Existing privacy policy

**Settings → Legal → Privacy Policy** opens the localized first-party policies.
Compare the public **Noctalia Meditation** sections with the [six policy sources](../../../docs-src/content/pages/legal.privacy)
before submission. Confirm that each covers program progress, local deletion
and reading the session and story text aloud.

- [English](https://noctalia.app/en/privacy-policy/)
- [Français](https://noctalia.app/fr/politique-confidentialite/)
- [Español](https://noctalia.app/es/politica-privacidad/)
- [Deutsch](https://noctalia.app/de/datenschutz/)
- [Italiano](https://noctalia.app/it/privacy-policy/)
- [Português (Brasil)](https://noctalia.app/pt-br/politica-de-privacidade/)

The [site sources](../../../docs-src/content/pages/legal.privacy) distinguish Meditation from the Noctalia dream journal and Lucid; their collection does not carry over to Meditation. TiMax is named as controller and [contact@noctalia.app](mailto:contact@noctalia.app) is the published privacy contact.

## If one-time world purchases are activated

Do not file the no-collection answers above for an enabled-sales build. The code requests non-subscription store products and uses store receipts and RevenueCat customer information to validate, unlock and restore worlds. It calls `Purchases.configure` without a custom app user ID; the SDK uses its own anonymous ID. The platform store handles the payment, not Meditation.

- **Apple:** with that anonymous configuration and no integrations or way to link the ID to an individual, RevenueCat's guidance calls for **Purchase History → App Functionality and Analytics** (RevenueCat reporting), **not linked to the user's identity**, and **not used for tracking**. Recheck linked data and identifier answers against the final configuration.
- **Google Play:** declare **Financial info → Purchase history**, **collected**, **not processed ephemerally**, for **App functionality and Analytics**. RevenueCat encrypts data in transit. Do not mark the transfer as shared only if RevenueCat qualifies as a service provider acting on TiMax's behalf and no other sharing applies. Confirm required vs optional from the final data flow (the existing enabled-sales flow would initialize at startup, not only on purchase); confirm the deletion-request process before asserting it on the form. Review the final SDK settings for any additional identifiers, partners or data types.
- Update the published Meditation policy in all locales before submitting an enabled-sales build: describe the single-purchase model, store and RevenueCat processing, data and purposes, applicable retention and deletion, support contact, and any active partners. A local reset does not delete store or processor purchase records.

## Checks for every candidate

Before filing either form, inspect the built SDKs and production options
(including store SDKs and Android's native services). Check outbound traffic
on clean launch, during practice, program enrollment, reminders and any enabled
purchase or restore paths. Exercise speech off, on and unavailable in a
meditation, a story and a breathing exercise. Distinguish the app’s traffic
from system services and confirm what the selected speech engine processes.
Verify that **Erase my data** removes saved program dates after relaunch.
For iOS, inspect the bundled privacy manifests and required-reason API
declarations separately from the nutrition label. This kit contains no signed
candidate or runtime network trace.

References: [Apple App Privacy Details](https://developer.apple.com/app-store/app-privacy-details/), [Google Play Data safety](https://support.google.com/googleplay/android-developer/answer/10787469), [RevenueCat / Apple](https://www.revenuecat.com/docs/platform-resources/apple-platform-resources/apple-app-privacy), [RevenueCat / Google Play](https://www.revenuecat.com/docs/platform-resources/google-platform-resources/google-plays-data-safety).
