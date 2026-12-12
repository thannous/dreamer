# Noctalia Lucid Trainer — architecture

The [release runbook](LUCID_TRAINER_RELEASE.md) and
[identity decision](LUCID_TRAINER_SHARED_IDENTITY_ADR.md) cover provider
setup and account policy. The [product specification](../../specs/noctalia-lucid-trainer.md)
defines the scope of practice.

## Product boundary

Lucid Trainer is a wellness and skills-training companion. It helps people build daytime awareness, prepare before sleep, optionally use cautious night cues, reflect after waking, and adjust a weekly routine. It does not diagnose, treat, or guarantee lucid dreams.

Noctalia remains the journal and interpretation product. Lucid Trainer stores only training data: program progress, exercise completions, optional experience ratings, preferences, and sync metadata. Sending anything to Noctalia is an explicit action and uses a minimal summary; dream narratives never move automatically.

## Architectural choices

A separate [Lucid route root](architecture/TI561-LUCID-ROUTE-ROOT.md)
keeps the Dreamer journal out of ordinary training. An account or entitlement
never grants consent to transfer a narrative. The
[import decision](architecture/TI522-PRODUCT-SESSION-INTEGRATION.md)
covers the voluntary handoff.

Local practice remains usable offline. A user who turns off synchronization
can still have a cloud copy. A successful account-wide deletion, deletion of
Trainer data and a pause in synchronization mean different things to the user.
The [data screen tests](../../apps/lucid/tests/routes/lucidData.test.tsx)
and [storage tests](../../apps/lucid/core/services/__tests__/secureStorage.test.ts)
exercise the local guarantees. Encryption of local state cannot protect a
compromised unlocked device.

A scheduled night cue offers no guarantee of exact delivery. Focus, battery
policy, Doze and reboot restoration need evidence on the target binary.
[Notification tests](../../apps/lucid/core/services/__tests__/notifications.test.ts)
and [variant gates](../../scripts/check-lucid-trainer-gates.js)
cannot establish how a device behaves overnight.

## Scientific sources and limits

Essential content cites primary or peer-reviewed sources, including the International Lucid Dream Induction Study (`10.3389/fpsyg.2020.01746`), recent systematic review (`10.1111/jsr.13786`), earlier systematic review (`10.1016/j.concog.2012.07.003`), lucid dreaming in REM sleep (PubMed `35167686`), and the AASM/SRS adult sleep-duration consensus.

Evidence remains limited, heterogeneous, and often relies on self-report and selected participants. MILD has the strongest current cognitive-technique evidence; SSILD has promising but thinner independent replication; daytime reality tests alone have inconsistent evidence. The cited studies do not establish an individual success probability, long-term benefit, frequent-use safety, or a causal interpretation of this app's personal trends. Method comparisons are descriptive within-person observations with small samples and likely confounding, never diagnosis or scientific proof.

WBTB deliberately interrupts sleep and is always optional. Native audio scheduling does not detect REM or any sleep stage. Users are told to stop if practice harms rest, mood, clarity, or daytime functioning and to seek qualified help for persistent sleep problems, severe distress, confusion between dreaming and waking, or mental-wellbeing concerns. Lucid Trainer is neither medical care nor a substitute for professional support.

| Source | What it supports | What it does not establish |
| --- | --- | --- |
| DOI `10.3389/fpsyg.2020.01746` | Field comparison of induction combinations including MILD and SSILD | A predictable result for one person; attrition and self-report limit inference |
| DOI `10.1111/jsr.13786` | Systematic review of newer induction evidence | Equal certainty across methods or long-term safety evidence |
| DOI `10.1016/j.concog.2012.07.003` | Earlier systematic review of induction methods | A universally effective protocol |
| PubMed `35167686` | Physiological evidence that lucid dreaming occurs in activated REM sleep | That a training method will cause lucidity |
| DOI `10.5665/sleep.4716` | AASM/SRS consensus: healthy adults should regularly obtain at least seven hours | A personalized sleep prescription |

### Product claim rules

- Describe methods as practices or studied approaches, never treatments.
- Do not promise lucid dreams, dream control, sleep-stage detection, or health outcomes.
- Keep WBTB, awakenings, and night audio optional and subordinate to sleep.
- Avoid inference from a user's personal weekly sample beyond transparent, reversible coaching rules.
- Do not make core training dependent on AI, network access, or paid inference.
