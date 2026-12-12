# Qualification guard controls

Written before implementation. Existing UI journeys cannot safely manufacture a
foreign build/device, an SDK teardown failure, a stale report, filesystem capture
corruption, a process signal or concurrent source edits. The Node controls cover
only those failures. They use the observed SDK 0.20 report shape (trace pages under `results/`) and public fixtures;
real native/web journeys remain the proof of successful application behaviour.

The regression suites cover these failures.

- [Qualification](qualification.test.mjs) checks SDK errors, attempt cleanup,
  source changes, artifact integrity, ownership, complete coverage and interruption.
- [Native release](native-release.test.mjs) checks the selected build, device,
  installation and provenance. [Virtual links](test-support/virtual-links.mjs)
  exercise symlink and CocoaPods cases on hosts without symlink privileges.
- [Browser installation](install-browsers.test.mjs) and [benchmarks](benchmark-setup.test.mjs)
  cover incompatible versions, cancellation, invalid samples and failed installations.
- [Mock timing](mock-profile.test.mjs) isolates the optional categorization delay
  without an external provider call.

The 2026-10-06 owner decision supersedes the earlier installation and lock policy.
A failed installation or hash check permits diagnostics only. Release the wrapper’s
own lock when the SDK exits, keeping the failed verdict and diagnostics. Leave
unidentified sessions and recorders alone.

Two regressions motivated the qualification tests. A Dreamer Release crashed
when Metro reused an inlined Lucid marker. An interrupted Circle job left a
report and SDK log without final receipts. Preserve these partial artifacts
for diagnosis and report the run as incomplete.
