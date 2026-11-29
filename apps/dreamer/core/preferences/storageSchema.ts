import type { JournalLayoutPreference } from '@/apps/dreamer/core/types';

/** Device storage keys of Dreamer's own preferences. Key strings never change: they are the users' data. */
export const dreamerPreferenceStorageKeys = {
  notificationSettings: 'gemini_dream_journal_notification_settings',
  journalLayoutPreference: 'gemini_dream_journal_layout_preference',
  recordingInputModePreference: 'gemini_dream_journal_recording_input_mode_preference',
  reminderPromptDismissed: 'gemini_dream_journal_reminder_prompt_dismissed',
  staleAnalysisBannerDismissed: 'gemini_dream_journal_stale_analysis_banner_dismissed',
  recordingVoiceHintCompleted: 'gemini_dream_journal_recording_voice_hint_completed_v1',
  ritualPreference: 'gemini_dream_journal_ritual_preference',
  ritualProgress: 'gemini_dream_journal_ritual_progress',
  lastSeenReleaseNotesVersion: 'gemini_dream_journal_last_seen_release_notes_version',
  pendingRecordingNotification: 'gemini_dream_journal_pending_recording_notification_v1',
};

export const DEFAULT_JOURNAL_LAYOUT_PREFERENCE: JournalLayoutPreference = 'cards';

export function isJournalLayoutPreference(value: unknown): value is JournalLayoutPreference {
  return value === 'cards' || value === 'compact';
}
