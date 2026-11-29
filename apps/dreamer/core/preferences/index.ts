import { isMockModeEnabled } from '@/shared/platform/env';

import * as mock from './mock';
import * as real from './real';

/**
 * Dreamer's own preferences on the device: reminders, rituals, journal layout, release notes and capture input mode.
 * Mock mode (EXPO_PUBLIC_MOCK_MODE) keeps them in memory; release builds leave the mock out
 * (scripts/metro-native-stubs.js). Typing the choice from the real module makes the mock keep
 * the same functions.
 */
const storage: typeof real = isMockModeEnabled() ? mock : real;

export const getNotificationSettings = storage.getNotificationSettings;
export const saveNotificationSettings = storage.saveNotificationSettings;
export const getJournalLayoutPreference = storage.getJournalLayoutPreference;
export const saveJournalLayoutPreference = storage.saveJournalLayoutPreference;
export const getRecordingInputModePreference = storage.getRecordingInputModePreference;
export const saveRecordingInputModePreference = storage.saveRecordingInputModePreference;
export const getReminderPromptDismissed = storage.getReminderPromptDismissed;
export const saveReminderPromptDismissed = storage.saveReminderPromptDismissed;
export const getStaleAnalysisBannerDismissed = storage.getStaleAnalysisBannerDismissed;
export const saveStaleAnalysisBannerDismissed = storage.saveStaleAnalysisBannerDismissed;
export const getRecordingVoiceHintCompleted = storage.getRecordingVoiceHintCompleted;
export const saveRecordingVoiceHintCompleted = storage.saveRecordingVoiceHintCompleted;
export const getRitualPreference = storage.getRitualPreference;
export const saveRitualPreference = storage.saveRitualPreference;
export const getRitualStepProgress = storage.getRitualStepProgress;
export const saveRitualStepProgress = storage.saveRitualStepProgress;
export const getLastSeenReleaseNotesVersion = storage.getLastSeenReleaseNotesVersion;
export const saveLastSeenReleaseNotesVersion = storage.saveLastSeenReleaseNotesVersion;
export const getPendingRecordingNotification = storage.getPendingRecordingNotification;
export const savePendingRecordingNotification = storage.savePendingRecordingNotification;
export const clearPendingRecordingNotification = storage.clearPendingRecordingNotification;
