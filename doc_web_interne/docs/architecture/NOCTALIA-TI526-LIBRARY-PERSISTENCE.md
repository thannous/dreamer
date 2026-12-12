# TI-526 — Meditation library persistence

[Library tests](../../../apps/meditation/tests/services/libraryPersistence.test.ts)
exercise migration, hydration and retries. The two storage keys have no shared
transaction. A failed metadata write can leave newer progress alongside the
last saved metadata.

## Measured fixture

The deterministic test uses 400 practice records (the existing cap), one progress record, and 120 distinct five-second progress updates after migration. ASCII fixture JSON length equals UTF-8 bytes.

| Measure | Previous combined format | Split format |
| --- | ---: | ---: |
| Storage writes | 120 | 120 |
| Serialized bytes sent to storage | 3,233,260 | 13,180 |
| History-bearing payload serializations during updates | 120 | 0 |

Tests use fresh persistence instances to verify restoration, interruption recovery, failed reads/writes, ordering and unchanged retries. These figures are fixture measurements, not Android filesystem timings or production telemetry. Device qualification is recorded separately.

## Resume and abrupt termination

The existing periodic checkpoint remains every five seconds of playback progress. Pause, seek, session switch, timer expiry, background transition and provider teardown also request a save. With successful completed storage writes, an abrupt process termination can lose the progress since the last checkpoint (normally up to five seconds, plus any in-flight write latency). Storage failure or a delayed native callback can extend that window; shutdown callbacks are not guaranteed, and zero loss is not promised. Restoring the library never starts audio by itself.
