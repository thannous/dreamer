# TI-561 — Explicit post-route product bootstrap

The [bootstrap tests](../../../apps/dreamer/core/lib/__tests__/productBootstrap.test.ts)
record which work runs after navigation, what cancellation can stop and how
one failure affects the other actions.

## Verification

- Five focused bootstrap tests cover product selection, independent failures,
  deferred execution, scheduler cancellation, and already-started work.
- Existing two startup-paint tests pass.
- App and test TypeScript checks pass.
- Focused lint: zero errors; four existing root-layout `set-state-in-effect`
  warnings in unchanged effects.
- Import boundary checker passes (278 source files).

These tests prove invocation boundaries for this bootstrap, not absence of every
Journal import from a Lucid bundle, nor absence of all network traffic. No device,
startup timing, CPU, bundle-size or install measurement was performed for this
lot; no performance gain is claimed.

At the time of this extraction, signed-in users shared a subscription
service. Changing that coupling required separate commercial review.
