# Security Hardening Review: Noctalia AI Calls

## Evidence Basis

The original audit inspected the mobile orchestration, Edge Function routes, quota providers, durable image worker, and relevant migrations at revision `5a675e0d`. It found strong existing pieces—signed guest sessions, claim-before-cost analysis quotas, and an idempotent image queue—but split client/server ownership created redundant calls, stale-state races, and places where paid-work controls could drift.

The detailed evidence inventory is in [context.md](./context.md). The worktree contained unrelated voice-path edits at audit start; this review deliberately excludes them.

The [design review](proposals/centralize-ai-command-ownership.md)
selected a server-owned command. The [July 22 implementation record](implementation/server-owned-ai-command.md)
separates the local checks from the subsequent deployment.

The cost of private push delivery and separate public functions needs
measured polling volume or correlated latency to justify it. Production
telemetry also determines safe burst limits and when compatibility routes
can retire.
