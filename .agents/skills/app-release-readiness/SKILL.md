---
name: app-release-readiness
description: Audit a specific mobile build for its next release step using store, billing, distribution and real-device evidence.
---

Identify the candidate, channel and requested decision. Use the
[relevant gates](references/release-gates.md) and current provider evidence.
Report each gate’s observation, date and remaining uncertainty. Name the
blocking requirement and its owner, or the next check that would resolve it.

Limit the verdict to the requested scope. Full submission readiness requires
traceability from the selected build to real-device results. Distinguish a
provider still processing a build from a confirmed refusal or missing access.
Check the provider’s state before retrying an ambiguous transfer.
