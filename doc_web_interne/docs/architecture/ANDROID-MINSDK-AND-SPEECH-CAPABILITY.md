# Android minSdk and speech capability

The original floor of API 33 excluded devices capable of dictation.
The [minimum SDK check](../../../scripts/architecture-contract.test.mjs)
and [recognizer cases](../../../apps/dreamer/core/speech/__tests__/capability.test.ts)
cover the API 28 decision.

`minSdkVersion: 33` was introduced by commit `30308eb43` (2025-12-13), whose
message covers three backend security fixes — tier bypass, chat quota, and
subscription expiration — and never mentions Android, minSdk, or device
coverage. No architecture note accompanied it. The value excluded every device
below Android 13 with no recorded rationale.

Below API 33, the installed-locale list cannot establish that a local model
is available. The system recognizer can still use the network.

Recognizing French audio with an English model can produce a plausible
but false account of a dream. A language change needs an explicit choice.
The chat composer already defaults to text, so a missing microphone needs
no additional explanation there.

## Package visibility

The `<queries>` element for `android.speech.RecognitionService` is required for
`targetSdk` 30+ and is already present in the merged manifest, alongside a
`<package>` entry for `com.google.android.googlequicksearchbox`. This is a
`targetSdk` obligation and is unaffected by the `minSdk` change.

## Open items

- **Device coverage is not yet measured.** Play Console → *Statistics → Active
  devices by OS version* is the only source for what lowering the floor
  recovers. Record the figure here once read.
- **Physical testing on API 28–30 has not been done.** The code paths are
  covered by unit tests; ROMs without Google services and OEM recognizer
  variance are not.
- **Privacy declaration.** The `network` tier can send audio off-device through
  the system recognizer. Older shipped Noctalia versions can also use the legacy
  `/transcribe` backend route; keep their data flows in the Store declarations
  until those versions are no longer active.
