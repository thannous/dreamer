# Dreamer dictation

A system recognizer may use the network. The absence of an audio upload by
Dreamer alone cannot establish that dictation stayed on the device.
Use the [capability checks](../../apps/dreamer/core/speech/__tests__/capability.test.ts)
to interpret a result for a particular device and installed language.

## Device qualification

Try the signed app with a synthetic sentence on iOS and Android. Pause,
continue and correct the last word. Watch whether the preview and the saved
text preserve the intended sentence. Repeat with microphone access denied
and a draft already in the field.

- [Recognition, partial results and corrections](../../apps/dreamer/core/speech/__tests__/nativeRecognition.test.ts)
- [Missing recognizer, empty speech and no recording upload on iOS, Android and web](../../apps/dreamer/core/speech/__tests__/useRecordingSession.test.ts)
- [Separate Edge transcription endpoint](../../supabase/functions/api/routes/transcribe.test.ts)

Provider billing and quotas for direct API callers need separate review.
