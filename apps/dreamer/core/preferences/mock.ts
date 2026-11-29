/** Mock of Dreamer's preferences. */
import { DEFAULT_DAILY_REMINDER_SETTINGS } from '@/apps/dreamer/core/notifications/contract';
import {
  DEFAULT_JOURNAL_LAYOUT_PREFERENCE,
  isJournalLayoutPreference,
  scopedStorageKey,
  storageKeys,
} from '@/services/storageSchema';
import type {
  JournalLayoutPreference,
  NotificationSettings,
  RecordingInputModePreference,
  RitualStepProgress,
} from '@/lib/types';
import { getMockItem, mockStorage, setMockItem } from '@/shared/storage/mockDeviceStore';

export async function getNotificationSettings(): Promise<NotificationSettings> {
  console.log('[MOCK STORAGE] getNotificationSettings called');
  try {
    const savedSettings = mockStorage[storageKeys.notificationSettings];
    if (savedSettings) {
      const settings = JSON.parse(savedSettings) as NotificationSettings;
      console.log('[MOCK STORAGE] Returning saved notification settings');
      return settings;
    }
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to retrieve notification settings:', error);
  }
  console.log('[MOCK STORAGE] Returning default notification settings');
  return { ...DEFAULT_DAILY_REMINDER_SETTINGS };
}

export async function saveNotificationSettings(settings: NotificationSettings): Promise<void> {
  console.log('[MOCK STORAGE] saveNotificationSettings called:', settings);
  try {
    mockStorage[storageKeys.notificationSettings] = JSON.stringify(settings);
    console.log('[MOCK STORAGE] Notification settings saved');
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to save notification settings:', error);
    throw new Error('Failed to save notification settings');
  }
}

export async function getJournalLayoutPreference(): Promise<JournalLayoutPreference> {
  console.log('[MOCK STORAGE] getJournalLayoutPreference called');
  try {
    const savedPreference = mockStorage[storageKeys.journalLayoutPreference];
    if (savedPreference) {
      const preference = JSON.parse(savedPreference) as unknown;
      if (isJournalLayoutPreference(preference)) {
        console.log('[MOCK STORAGE] Returning saved journal layout preference:', preference);
        return preference;
      }
    }
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to retrieve journal layout preference:', error);
  }
  console.log('[MOCK STORAGE] Returning default journal layout preference');
  return DEFAULT_JOURNAL_LAYOUT_PREFERENCE;
}

export async function saveJournalLayoutPreference(preference: JournalLayoutPreference): Promise<void> {
  console.log('[MOCK STORAGE] saveJournalLayoutPreference called:', preference);
  try {
    mockStorage[storageKeys.journalLayoutPreference] = JSON.stringify(preference);
    console.log('[MOCK STORAGE] Journal layout preference saved');
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to save journal layout preference:', error);
    throw new Error('Failed to save journal layout preference');
  }
}

export async function getRecordingInputModePreference(
  actorScope?: string | null
): Promise<RecordingInputModePreference | null> {
  console.log('[MOCK STORAGE] getRecordingInputModePreference called');
  try {
    const scopedKey = scopedStorageKey(storageKeys.recordingInputModePreference, actorScope);
    const savedPreference =
      (await getMockItem(scopedKey)) ??
      (actorScope === 'guest' ? await getMockItem(storageKeys.recordingInputModePreference) : undefined);
    if (savedPreference) {
      const parsed = JSON.parse(savedPreference);
      if (parsed === 'text' || parsed === 'voice') {
        return parsed;
      }
    }
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to retrieve recording input mode preference:', error);
  }
  return null;
}

export async function saveRecordingInputModePreference(
  preference: RecordingInputModePreference,
  actorScope?: string | null
): Promise<void> {
  console.log('[MOCK STORAGE] saveRecordingInputModePreference called:', preference);
  try {
    await setMockItem(scopedStorageKey(storageKeys.recordingInputModePreference, actorScope), JSON.stringify(preference));
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to save recording input mode preference:', error);
    throw new Error('Failed to save recording input mode preference');
  }
}

export async function getReminderPromptDismissed(): Promise<boolean> {
  console.log('[MOCK STORAGE] getReminderPromptDismissed called');
  try {
    const savedPreference = mockStorage[storageKeys.reminderPromptDismissed];
    if (savedPreference) {
      return JSON.parse(savedPreference) === true;
    }
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to retrieve reminder prompt state:', error);
  }
  return false;
}

export async function saveReminderPromptDismissed(dismissed: boolean): Promise<void> {
  console.log('[MOCK STORAGE] saveReminderPromptDismissed called:', dismissed);
  try {
    mockStorage[storageKeys.reminderPromptDismissed] = JSON.stringify(dismissed);
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to save reminder prompt state:', error);
    throw new Error('Failed to save reminder prompt state');
  }
}

export async function getStaleAnalysisBannerDismissed(): Promise<boolean> {
  console.log('[MOCK STORAGE] getStaleAnalysisBannerDismissed called');
  try {
    const savedPreference = mockStorage[storageKeys.staleAnalysisBannerDismissed];
    if (savedPreference) {
      return JSON.parse(savedPreference) === true;
    }
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to retrieve stale analysis banner state:', error);
  }
  return false;
}

export async function saveStaleAnalysisBannerDismissed(dismissed: boolean): Promise<void> {
  console.log('[MOCK STORAGE] saveStaleAnalysisBannerDismissed called:', dismissed);
  try {
    mockStorage[storageKeys.staleAnalysisBannerDismissed] = JSON.stringify(dismissed);
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to save stale analysis banner state:', error);
    throw new Error('Failed to save stale analysis banner state');
  }
}

export async function getRecordingVoiceHintCompleted(actorScope?: string | null): Promise<boolean> {
  console.log('[MOCK STORAGE] getRecordingVoiceHintCompleted called');
  try {
    const savedFlag = mockStorage[scopedStorageKey(storageKeys.recordingVoiceHintCompleted, actorScope)];
    if (savedFlag) {
      return JSON.parse(savedFlag) === true;
    }
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to retrieve recording voice hint flag:', error);
  }
  return false;
}

export async function saveRecordingVoiceHintCompleted(
  completed: boolean,
  actorScope?: string | null
): Promise<void> {
  console.log('[MOCK STORAGE] saveRecordingVoiceHintCompleted called:', completed);
  try {
    mockStorage[scopedStorageKey(storageKeys.recordingVoiceHintCompleted, actorScope)] =
      JSON.stringify(completed);
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to save recording voice hint flag:', error);
    throw new Error('Failed to save recording voice hint flag');
  }
}

export async function getRitualPreference(): Promise<string | null> {
  console.log('[MOCK STORAGE] getRitualPreference called');
  try {
    const savedPreference = mockStorage[storageKeys.ritualPreference];
    if (savedPreference) {
      const preference = JSON.parse(savedPreference) as string;
      console.log('[MOCK STORAGE] Returning saved ritual preference:', preference);
      return preference;
    }
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to retrieve ritual preference:', error);
  }
  console.log('[MOCK STORAGE] No ritual preference set yet');
  return null;
}

export async function saveRitualPreference(preference: string): Promise<void> {
  console.log('[MOCK STORAGE] saveRitualPreference called:', preference);
  try {
    mockStorage[storageKeys.ritualPreference] = JSON.stringify(preference);
    console.log('[MOCK STORAGE] Ritual preference saved');
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to save ritual preference:', error);
    throw new Error('Failed to save ritual preference');
  }
}

export async function getRitualStepProgress(): Promise<RitualStepProgress | null> {
  console.log('[MOCK STORAGE] getRitualStepProgress called');
  try {
    const savedProgress = mockStorage[storageKeys.ritualProgress];
    if (savedProgress) {
      const parsed = JSON.parse(savedProgress) as RitualStepProgress;
      console.log('[MOCK STORAGE] Returning ritual step progress');
      return parsed;
    }
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to retrieve ritual step progress:', error);
  }
  console.log('[MOCK STORAGE] No ritual step progress set yet');
  return null;
}

export async function saveRitualStepProgress(progress: RitualStepProgress): Promise<void> {
  console.log('[MOCK STORAGE] saveRitualStepProgress called');
  try {
    mockStorage[storageKeys.ritualProgress] = JSON.stringify(progress);
    console.log('[MOCK STORAGE] Ritual step progress saved');
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to save ritual step progress:', error);
    throw new Error('Failed to save ritual step progress');
  }
}

export async function getLastSeenReleaseNotesVersion(): Promise<string | null> {
  const savedVersion = mockStorage[storageKeys.lastSeenReleaseNotesVersion];
  if (!savedVersion) return null;
  try {
    const parsed = JSON.parse(savedVersion) as unknown;
    return typeof parsed === 'string' && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveLastSeenReleaseNotesVersion(version: string): Promise<void> {
  mockStorage[storageKeys.lastSeenReleaseNotesVersion] = JSON.stringify(version);
}

export async function getPendingRecordingNotification(): Promise<'/recording' | null> {
  const serialized = mockStorage[storageKeys.pendingRecordingNotification];
  if (!serialized) return null;
  try {
    const parsed = JSON.parse(serialized) as unknown;
    if (parsed === '/recording') return parsed;
    if (
      parsed &&
      typeof parsed === 'object' &&
      'url' in parsed &&
      (parsed as { url?: unknown }).url === '/recording'
    ) {
      return '/recording';
    }
  } catch {
    // Ignore corrupted test state.
  }
  return null;
}

export async function savePendingRecordingNotification(url: '/recording'): Promise<void> {
  mockStorage[storageKeys.pendingRecordingNotification] = JSON.stringify({
    url,
    queuedAt: Date.now(),
  });
}

export async function clearPendingRecordingNotification(): Promise<void> {
  delete mockStorage[storageKeys.pendingRecordingNotification];
}
