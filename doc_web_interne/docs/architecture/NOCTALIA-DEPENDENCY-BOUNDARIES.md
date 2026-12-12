# Noctalia — dependency boundaries (TI-527)

[Import checks](../../../scripts/check-monorepo-boundaries.js) and
[verification routing](../../../verify-local.config.mjs) supersede the
TI-527 CircleCI classifier.

Computed imports, new aliases and native integrations still need review.
A missing import in a bundle cannot establish what an installed app sends
over the network. Hosted build triggers also require provider evidence.
