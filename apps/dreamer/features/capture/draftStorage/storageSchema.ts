import type { RecordingDraftScope } from '@/apps/dreamer/core/types';

// Unscoped drafts predate account ownership and must remain unclaimed.
export const recordingDraftKey = (scope: RecordingDraftScope): string =>
  `gemini_dream_journal_recording_transcript:${scope}`;

export const GUEST_RECORDING_DRAFT_KEY = recordingDraftKey('guest');
