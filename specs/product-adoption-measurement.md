# Product adoption measurement

## Questions and units

Keep three separate measurements. Do not join first-party journey IDs with GA4, accounts,
Play installs, dream identifiers, transcripts or fingerprints.

1. Website → product: distinct sessions with a click to Play or the web application / measured
   sessions on the same four pages and dates. This is click-through, not installation attribution.
2. Activation: measured onboarding-completion journeys with a durable `recording_saved` in the
   following 24 hours / measured onboarding-completion journeys with 24h observation.
3. Return: `dream_save_milestone` return events / mature first-save cohort events, per platform.
   A return requires another new dream saved on a later UTC date, within 168h of the first save.
   Two dreams saved the same UTC day do not count as a return.

These are optional measurement populations, not all users or unique people. A first-save cohort
starts when a new dream is saved into an empty local journal while measurement is enabled.
Imports, pre-existing journals, failed writes and updates to an existing dream do not enroll.
Clearing a journal/storage or resetting consent can change cohort membership; this is not a
cross-device lifetime-user metric.

[Collection and consent](../shared/analytics/productAnalytics.ts) ·
[Reporting thresholds and sample inputs](../scripts/product-funnel.test.js) ·
[Privacy assessment](../doc_web_interne/docs/product-analytics-privacy-assessment.md)

## Operating limits

Use `npm run analytics:baseline -- --help` for aggregate inputs and SQL generation.
Run queries only on an authorized read-only connection. Keep aggregate exports
local and untracked. Observe cohort maturity and allow for late offline delivery.
Guest web events require sign-in for delivery. Opt-out and queue expiry can lower
observed counts.

## Website source

Reuse GA4 property **546804604**, exploration **SEO — clics vers le produit**:
https://analytics.google.com/analytics/web/#/analysis/a402116976p546804604/edit/PkCJo2-9QIOc-ioN94V5mA

The scope is `/de/guides/traumsymbole-lexikon`, `/es/blog/suenos-de-agua`, `/it/simboli/cane`,
`/it/simboli/fuoco`. Use the existing **Sessions mesurées** denominator and **Sessions avec clic**
numerator with identical date/page scope. Clics par emplacement supplies diagnostics only.
Never sum per-link or daily unique-session rows into a deduplicated overall numerator, and never
use GSC search clicks as the denominator. Play and web click sessions can overlap.

Verify processing and QA exclusion at the source. The partial September 20 test
day cannot establish a clean baseline. The production event table was empty at
the original audit. Exclude future QA traffic before testing. Dream text cannot
identify a tester.

Production collection requires a separate privacy and Store review, release
authorization and end-to-end checks of consent, opt-out and QA exclusion.
