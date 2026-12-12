// The noctalia.app production publish guard (scripts/check-site-publish-proof.mjs)
// against proofs written by the real engine (scripts/verify-local.mjs) in
// scratch repositories, the way the sibling repositories test their deploy
// guards: only a passed `release` proof of HEAD = origin/master on a clean
// checkout unlocks a production publish, and nothing overrides that.
// Run: node --test scripts/test-check-site-publish-proof.mjs

// Keep the single-file entry point for local use. The verifier passes the
// three files directly to node --test so they can run in separate processes.
import './test-publish-proof-git.mjs';
import './test-publish-proof-cli.mjs';
import './test-publish-proof-targets.mjs';
