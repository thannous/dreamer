# Lucid Trainer notification cues

These four original cue timbres are generated locally with FFmpeg. Each has
three native amplitude variants (`very_low`, `low`, and `gentle`) so the app
does not pretend that notification volume can be changed at runtime. All twelve
files are mono, 16 kHz, 16-bit PCM WAV files lasting 1.2 seconds (about 38 KB
each; about 450 KB total). Their peaks range from -33.6 to -23.5 dBFS, and every
cue is faded in/out to avoid a sharp onset.

The chime is the only cue the app plays now (`LUCID_TLR_SOUND_ID`): it matches no
ambience, so it can be learned as a signal. Rain, ocean and brown noise stay
bundled because cues scheduled by an earlier version still name them; the very low
rain also marks guided ritual steps.

The chime is used three times:

- by `expo-audio` for the conscious preview;
- by `expo-audio` for the bedtime signal training;
- by the `expo-notifications` config plugin as native notification sounds.

The selected volume is mapped to the same amplitude band for native scheduling
and preview (the preview is capped at the `low` band). Notification playback
still follows the device notification volume; the UI says so explicitly.
Replacing a sound or changing the `expo-notifications` sound list requires a
new native build.

Generation filters:

- chime: three rising notes (C5 523 Hz, E5 659 Hz, G5 784 Hz) starting at 0, 280 and
  560 ms, each with an 18 % octave harmonic, a 30 ms attack and an exponential decay,
  then a 300 ms fade-out; peaks at -33.5, -27.5 and -23.5 dBFS;
- rain: low-amplitude pink noise, 250 ms fade-in, 400 ms fade-out;
- ocean: low-amplitude 392 Hz tone, 300 ms fade-in, 450 ms fade-out;
- brown noise: low-amplitude brown noise filtered to 90–900 Hz, 250 ms fade-in,
  400 ms fade-out.
