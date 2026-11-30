# Noctalia SEO priority corrections

Source export: [historical Search Console snapshots](https://github.com/thannous/dreamer/tree/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/search-console) (`2026-02-03_to_2026-05-02`)
Period: 2026-02-03 to 2026-05-02
Generated: 2026-05-04

## Baseline

- Total clicks: 952
- Total impressions: 334,231
- Average CTR: 0.28%
- Average position: 10.6

## Top 10 corrections

### 1. `/es/simbolos/hospital` - completed in this batch

- Evidence: 21,205 impressions, 52 clicks, 0.25% CTR, average position 6.9.
- Query proof: `soñar con hospital` has 712 impressions at position 8.6; `que significa soñar con un hospital` has 417 impressions at position 8.0; `que significa soñar con hospital` has 390 impressions at position 7.5.
- Intent: Spanish informational searchers want a direct meaning, then variants such as being in a hospital, doctors, nurses, sick people, and health anxiety.
- Correction: Rewrite the Spanish page intro and FAQ around the exact high-impression phrases, add matching multilingual FAQ content, keep FAQ JSON-LD synchronized with visible content, and replace unresolved related symbols with valid internal links.
- Expected impact: Higher CTR from a clearer snippet and better passage matching for queries already ranking on page one.

### 2. `/es/simbolos/puerta`

- Evidence: 26,096 impressions, 103 clicks, 0.39% CTR, average position 8.0.
- Query proof: `soñar con abrir una puerta cerrada` has 226 impressions at position 9.8; related door-opening variants appear in the page-query export.
- Intent: Users are asking about transition, blocked access, opportunity, and open/closed door scenarios.
- Correction: Add sections for closed door, open door, opening a door, doors at home, and repeated doors; rewrite title/meta around "soñar con puertas" and "abrir una puerta cerrada"; add FAQPage JSON-LD if not already specific.
- Expected impact: Largest CTR upside in the current symbol set because impressions are highest and ranking is already strong.

### 3. `/es/blog/suenos-de-agua`

- Evidence: 19,386 impressions, 36 clicks, 0.19% CTR, average position 7.5.
- Query proof: `soñar con inundacion` has 220 impressions at position 11.2 on this page; `que significa soñar con inundaciones` has 158 impressions at position 10.7; the blog also catches sea-water flooding queries.
- Intent: Searchers mix broad water meaning with flood-specific fear, home, sea, and overwhelm interpretations.
- Correction: Split the intro into direct answers for water versus flood intent, add jump links for flood, sea water, drowning, clean water, dirty water, and emotional overwhelm; internally link to `/es/simbolos/inundacion` and `/es/simbolos/agua`.
- Expected impact: Better query-to-section alignment and reduced cannibalization between the water blog and flood symbol page.

### 4. `/es/simbolos/puente`

- Evidence: 15,150 impressions, 44 clicks, 0.29% CTR, average position 7.1.
- Query proof: `soñar con puente roto` has 84 impressions at position 5.5; `que significa soñar con un puente que se rompe` has 97 impressions at position 6.9; `que significa soñar con puente roto y agua` has 62 impressions at position 8.2.
- Intent: Users want scenario meanings: broken bridge, bridge over water, unsafe bridge, crossing, falling, or transition.
- Correction: Add explicit scenario blocks for broken bridge, bridge over water, crossing safely, not crossing, and fear of falling; update SERP copy to mention "puente roto y agua".
- Expected impact: CTR and featured-snippet upside from answering the long-tail question directly.

### 5. `/es/blog/suenos-de-volar`

- Evidence: 12,582 impressions, 22 clicks, 0.17% CTR, average position 7.9.
- Query proof: `soñar que vuelas` has 164 impressions at position 4.9; `soñar que vuelo` has 64 impressions at position 1.4; related queries include `significado de soñar volando en el aire` and `soñar con volar a voluntad`.
- Intent: Users compare freedom, control, escape, lucid dreaming, and flying at will.
- Correction: Rewrite title/meta to include "soñar que vuelas"; add sections for flying high, flying at will, difficulty flying, falling after flying, and lucid-control interpretation; link to lucid dreaming guide.
- Expected impact: Strong CTR upside because the page ranks on page one but the snippet does not appear specific enough.

### 6. `/es/blog/suenos-de-muerte`

- Evidence: 6,457 impressions, 8 clicks, 0.12% CTR, average position 2.3.
- Query proof: `que significa soñar que matas a alguien` has 128 impressions at position 1.0; `que significa soñar que me muero` has 77 impressions at position 1.0.
- Intent: Searchers want a reassuring, specific answer about death, killing someone, dying, or someone close dying in a dream.
- Correction: Rewrite title/meta to reduce anxiety and cover the strongest variants, add a scenario summary near the top, and add FAQPage entries for `me muero`, `matas a alguien`, and `alguien muere`.
- Expected impact: Very high CTR upside because the page already ranks near the top but does not earn enough clicks.

### 7. `/es/simbolos/bosque`

- Evidence: 10,098 impressions, 21 clicks, 0.21% CTR, average position 6.2.
- Query proof: `soñar con bosque`, `soñar con bosque oscuro`, `soñar con un bosque oscuro`, and `que significa soñar con un bosque verde` are active matches.
- Intent: Users distinguish dark forest, green forest, being lost, fear, and exploration.
- Correction: Add scenario-first content for dark forest, green forest, being lost, walking through a forest, and escaping; rewrite snippet to surface both "bosque oscuro" and "bosque verde".
- Expected impact: High CTR upside because average ranking is strong but the page is under-clicked.

### 8. `/it/simboli/porta`

- Evidence: 10,514 impressions, 44 clicks, 0.42% CTR, average position 7.4.
- Query proof: `sognare di trovare la porta di casa aperta` has 68 impressions at position 9.6; `sognare una porta che si apre` has 65 impressions at position 9.4; `sognare di non riuscire ad aprire una porta` appears around position 8.2.
- Intent: Italian users are looking for open door, closed door, house door, and blocked-threshold meanings.
- Correction: Localize the title/meta around real Italian query language, add blocks for `porta di casa aperta`, `porta che si apre`, `chiudere una porta`, and blocked doors; add localized FAQPage schema.
- Expected impact: Improves coverage in a language where the page already has meaningful demand.

### 9. `/es/simbolos/lobo`

- Evidence: 9,155 impressions, 23 clicks, 0.25% CTR, average position 8.6.
- Query proof: `soñar con lobos` has 424 impressions at position 10.3; `que significa soñar con un lobo` has 286 impressions at position 10.4; `soñar con un lobo` has 209 impressions at position 10.5.
- Intent: Users want singular/plural wolf meanings, threat, instinct, pack, protection, and pursuit.
- Correction: Add sections for one wolf, many wolves, wolf attacking, friendly wolf, pack of wolves, and being chased; update FAQ and internal links to animal-symbol pages.
- Expected impact: Moves high-impression terms from positions 10-11 toward the top half of page one.

### 10. `/en/blog/precognitive-dreams-science`

- Evidence: 6,985 impressions, near-zero CTR at 0.01%, average position 8.4.
- Query proof: `confirmation bias in precognitive dreams` has 183 impressions at position 4.8.
- Intent: Users are likely looking for a scientific explanation, not mystical dream interpretation.
- Correction: Reframe title/meta around "precognitive dreams, science, and confirmation bias"; add a concise answer block explaining coincidence, memory bias, probability, and when to keep a dream journal.
- Expected impact: Biggest snippet mismatch opportunity in the English blog set.

## Next batch recommendation

After publishing the hospital update, prioritize pages 2-5 as one Spanish batch. They share the same template and intent pattern: high impressions, page-one average position, low CTR, and clear scenario queries. Measure changes on a 28-day window after Google has reprocessed the pages.

## Batch log

- 2026-05-04: Updated `hospital` symbol content across `en`, `fr`, `es`, `de`, and `it`.
- 2026-05-04: Added symbol-specific FAQ support to the symbol page generator so visible FAQ content and FAQPage JSON-LD stay aligned.
