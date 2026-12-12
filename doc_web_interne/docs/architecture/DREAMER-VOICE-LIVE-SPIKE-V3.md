# Dreamer Voice Live Spike V3 (TI-428)

> **Status (2026-10-23): removed from the app.** The spike code, its dev route,
> its Settings debug entry and its tests were deleted to simplify Dreamer; this
> page is kept as history. `expo-speech` stays installed until the next native
> build, because removing a native module changes the fingerprint runtime version.
> Meditation also keeps its separate `expo-speech` dependency for breathing guidance;
> Dreamer dictation continues to use `expo-speech-recognition`. Links below point to
> the last implementation before removal; the commands and results are historical.

## Goal

Decide whether Prototype A can host a barge-in voice loop without speaking or
thinking before the last user segment is confirmed persisted.

## Prototype A (retired)

Native STT -> confirmed persist -> text AI -> `expo-speech`.

Pure persistable module: [`lib/voiceLiveSpike.ts`](https://github.com/thannous/dreamer/blob/4e4f292f94bcb9c9c380536536996e370e98b9a2/lib/voiceLiveSpike.ts).

| Boundary | Location |
|---|---|
| Gate / persist-first loop / stub AI | [`lib/voiceLiveSpikeHost.ts`](https://github.com/thannous/dreamer/blob/4e4f292f94bcb9c9c380536536996e370e98b9a2/lib/voiceLiveSpikeHost.ts) |
| Session lane | `voice_live_spike_v3:{dreamId}` via [`services/voiceLiveSpikeStorage.ts`](https://github.com/thannous/dreamer/blob/4e4f292f94bcb9c9c380536536996e370e98b9a2/services/voiceLiveSpikeStorage.ts) |
| Debug enablement | `dreamer.voiceLiveSpike.v3.debug` |
| Local flag | `dreamer.voiceLiveSpike.v3.flag` |
| TTS after persist | [`services/voiceLiveSpikeTts.ts`](https://github.com/thannous/dreamer/blob/4e4f292f94bcb9c9c380536536996e370e98b9a2/services/voiceLiveSpikeTts.ts) (`expo-speech`) |
| Native STT reuse | `useRecordingSession` inside [`components/dev/VoiceLiveSpikeHost.tsx`](https://github.com/thannous/dreamer/blob/4e4f292f94bcb9c9c380536536996e370e98b9a2/components/dev/VoiceLiveSpikeHost.tsx) |
| Route | [`app/dev/voice-live-spike.tsx`](https://github.com/thannous/dreamer/blob/4e4f292f94bcb9c9c380536536996e370e98b9a2/app/dev/voice-live-spike.tsx) returns `null` outside `__DEV__` |
| Settings entry | [`components/dev/VoiceLiveSpikeDebugEntry.tsx`](https://github.com/thannous/dreamer/blob/4e4f292f94bcb9c9c380536536996e370e98b9a2/components/dev/VoiceLiveSpikeDebugEntry.tsx) returns `null` outside `__DEV__` |

## Decision — 2026-09-03

**NO-GO for complete implementation now.** This is not a technical failure of
Prototype A, and it is not a go.

`evaluateVoiceLiveGoNoGo` already encodes the split: missing TI-429 proof returns
`blocked_ti_429`, not `go_a` and not `no_go_a`. Option B stays ineligible until a
recorded Prototype A no-go is **latency-only**. Unmeasured p95 is not a latency
miss.

```mermaid
flowchart TD
  local[Local Prototype A invariants] --> metrics{Dated device metrics?}
  metrics -->|no / INDÉTERMINÉ| nogo[NO-GO complete implementation]
  metrics -->|yes| gates{p95 / cost / WER / privacy}
  gates -->|all pass| goa[GO Prototype A]
  gates -->|latency only| optb[Consider Option B]
  gates -->|invariant / cost / privacy miss| hard[Hard no-go A]
  nogo --> reopen[Reopen only with TI-429 evidence]
```

### Proven locally

- Persist-before-AI/TTS: `request_ai` and `speak` stay blocked on `await_persist`.
- Original transcript isolation: recall / analysis / chat point at ids and hashes only.
- Audio retention defaults to `off`.
- Offline capture may persist and queue; it must not think or speak.
- Barge-in from `thinking` or `speaking` stops speech, keeps the last persisted
  segment, and lands on `interrupted`.
- Quota and max AI turns emit `ineligible`, never a silent AI/TTS command.
- Isolated host remains `__DEV__` + debug enablement + `dreamer.voiceLiveSpike.v3`,
  off by default. AI is a local deterministic stub. No Gemini, backend, quota RPC,
  or purchase path.

Those proofs are Jest / typecheck / lint on the kernel and isolated host. They are
not device proof, not Release-binary proof, and not model-cost proof.

### INDÉTERMINÉ — not measured, not failed

| Gate | Budget | Evidence 2026-09-03 |
|---|---|---|
| p95 end of speech → persist ack | 1_200 ms | INDÉTERMINÉ — no dated device timing |
| p95 persist ack → first AI token | 2_500 ms | INDÉTERMINÉ — stub first token is not model latency |
| p95 first token → audible TTS | 700 ms | INDÉTERMINÉ — no dated audible TTS timing |
| p95 barge-in → speech stop | 250 ms | INDÉTERMINÉ — no dated barge-in timing |
| WER French | record substitutions / deletions / insertions | INDÉTERMINÉ — no FR spoken corpus |
| WER English | same | INDÉTERMINÉ — no EN spoken corpus |
| Cost / 5 persisted AI turns | USD 0.05 | INDÉTERMINÉ — local stub is USD 0.00 and is not model-cost proof |
| Offline persist + queue, no answer | local persistence | Local kernel only; device unproven |
| Interruption / reprise | barge-in | Local kernel only; device unproven |
| Privacy | retention off; original transcript never in AI turns; no audio upload | Local kernel only; device unproven |

### Local / device protocol

| Check | Where | How | Pass only if |
|---|---|---|---|
| Persist-before-AI | Local Jest already; device on `/dev/voice-live-spike` | Capture a chat segment, confirm persist, then watch `request_ai` / TTS. Kill or interrupt before persist. | No AI/TTS command before `persistedAt`. Device row stays unproven until recorded. |
| p95 persist | Device debug host | ≥ 20 end-of-speech → persist-ack timestamps. | p95 ≤ 1_200 ms |
| p95 AI | Device + real text model | ≥ 20 persist-ack → first model token timestamps. | p95 ≤ 2_500 ms. Stub tokens do not count. |
| p95 TTS | Device `expo-speech` | ≥ 20 first-token → first audible-speech timestamps. | p95 ≤ 700 ms |
| p95 barge-in | Device while `thinking` or `speaking` | ≥ 20 barge-in → speech-stop timestamps. | p95 ≤ 250 ms; last persisted segment unchanged |
| WER FR | Device native STT | Read a fixed French script, save the transcript, score WER. | Dated FR WER; no silent skip |
| WER EN | Device native STT | Same with a fixed English script. | Dated EN WER; no silent skip |
| Cost / 5 turns | Real text AI, 5 persisted turns | Sum billed USD for that session. | ≤ USD 0.05. A `$0` stub is not model-cost proof. |
| Offline | Airplane mode on the debug host | Capture, persist, queue. | Status `offline` / `queue_offline`; no `request_ai` or `speak` |
| Interruption | Barge-in during TTS, then reprise | Stop speech, keep last persisted segment, return to listen/offline. | No invented extra AI turn |
| Privacy | Debug host + payload inspection | Start without opt-in; inspect `request_ai` / spoken turns / storage. | `audioRetention=off`; original transcript absent; no audio upload |

TI-429 matrix ids: `voice-live-p95-persist`, `voice-live-p95-ai`,
`voice-live-p95-tts`, `voice-live-p95-barge-in`, `voice-live-wer-fr`,
`voice-live-wer-en`, `voice-live-cost-five-turns`, `voice-live-offline`,
`voice-live-interrupt`, `voice-live-privacy`.
