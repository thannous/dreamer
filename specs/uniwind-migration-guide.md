# Dreamer styling and motion

[Why Uniwind](adr-001-nativewind-vs-uniwind.md) ·
[Theme sources](../shared/design/noctaliaPalette.ts) ·
[Token mappings](../scripts/check-brand-tokens.js) ·
[Motion primitives](../shared/ui/motion)

## Migration choices

Move one component at a time. Preserve its measured dimensions and any deliberate
absence of line height. A nearby type token may change wrapping or clip text
when iOS shrinks it to fit.

Keep computed geometry, native shadows, transforms and colour-valued props in
TypeScript. Uniwind applies inline styles last. A wrapper that owns its frame
needs to pass a class through for a caller to change that frame.
Named font families already include their weight.

## Motion

Peers switch instantly. Frequent actions need little movement. Reserve expressive
motion for rare events and keep a gentler fade with reduced motion. A recycled
list row should never replay its entrance.

Springs can carry the velocity of an interrupted gesture. A visual response should
coincide with its haptic. Check interruptions, reversals and scrolling on the
target device, particularly on slower Android hardware.
