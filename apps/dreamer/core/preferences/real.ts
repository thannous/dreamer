/** Dreamer's own preferences (reminders, rituals, journal layout, capture input), on the shared device store. */
import { DEFAULT_DAILY_REMINDER_SETTINGS } from '@/apps/dreamer/core/notifications/contract';
import {
  DEFAULT_JOURNAL_LAYOUT_PREFERENCE,
  dreamerPreferenceStorageKeys,
  isJournalLayoutPreference,
} from '@/apps/dreamer/core/preferences/storageSchema';
import { scopedStorageKey } from '@/shared/storage/schema';
import { getItem, removeItem, setItem } from '@/shared/storage/deviceStore';
import type {
  JournalLayoutPreference,
  NotificationSettings,
  RecordingInputModePreference,
  RitualStepProgress,
} from '@/apps/dreamer/core/types';

export async function getNotificationSettings(): Promise<NotificationSettings> {
  try {
    const savedSettings = await getItem(dreamerPreferenceStorageKeys.notificationSettings);
    if (savedSettings) {
      const parsed = JSON.parse(savedSettings) as unknown;

      // Handle migration from old format with isEnabled to new format with separate flags
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        'isEnabled' in parsed &&
        !('weekdayEnabled' in parsed)
      ) {
        const oldFormat = parsed as { isEnabled: boolean; weekdayTime?: string; weekendTime?: string };
        const migratedSettings: NotificationSettings = {
          weekdayEnabled: oldFormat.isEnabled,
          weekdayTime: oldFormat.weekdayTime || DEFAULT_DAILY_REMINDER_SETTINGS.weekdayTime,
          weekendEnabled: oldFormat.isEnabled,
          weekendTime: oldFormat.weekendTime || DEFAULT_DAILY_REMINDER_SETTINGS.weekendTime,
        };
        // Save migrated settings back to storage
        await saveNotificationSettings(migratedSettings);
        return migratedSettings;
      }

      return parsed as NotificationSettings;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve notification settings:', error);
    }
  }
  return { ...DEFAULT_DAILY_REMINDER_SETTINGS };
}

export async function saveNotificationSettings(settings: NotificationSettings): Promise<void> {
  try {
    await setItem(dreamerPreferenceStorageKeys.notificationSettings, JSON.stringify(settings));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save notification settings:', error);
    }
    throw new Error('Failed to save notification settings');
  }
}

export async function getJournalLayoutPreference(): Promise<JournalLayoutPreference> {
  try {
    const savedPreference = await getItem(dreamerPreferenceStorageKeys.journalLayoutPreference);
    if (savedPreference) {
      const parsed = JSON.parse(savedPreference) as unknown;
      if (isJournalLayoutPreference(parsed)) {
        return parsed;
      }
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve journal layout preference:', error);
    }
  }
  return DEFAULT_JOURNAL_LAYOUT_PREFERENCE;
}

export async function saveJournalLayoutPreference(preference: JournalLayoutPreference): Promise<void> {
  try {
    await setItem(dreamerPreferenceStorageKeys.journalLayoutPreference, JSON.stringify(preference));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save journal layout preference:', error);
    }
    throw new Error('Failed to save journal layout preference');
  }
}

export async function getRecordingInputModePreference(
  actorScope?: string | null
): Promise<RecordingInputModePreference | null> {
  try {
    const scopedKey = scopedStorageKey(dreamerPreferenceStorageKeys.recordingInputModePreference, actorScope);
    const savedPreference =
      (await getItem(scopedKey)) ??
      (actorScope === 'guest' ? await getItem(dreamerPreferenceStorageKeys.recordingInputModePreference) : null);
    if (savedPreference) {
      const parsed = JSON.parse(savedPreference);
      if (parsed === 'text' || parsed === 'voice') {
        return parsed;
      }
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve recording input mode preference:', error);
    }
  }
  return null;
}

export async function saveRecordingInputModePreference(
  preference: RecordingInputModePreference,
  actorScope?: string | null
): Promise<void> {
  try {
    await setItem(
      scopedStorageKey(dreamerPreferenceStorageKeys.recordingInputModePreference, actorScope),
      JSON.stringify(preference)
    );
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save recording input mode preference:', error);
    }
    throw new Error('Failed to save recording input mode preference');
  }
}

/**
 * Whether the in-app "morning reminder" opt-in card was dismissed. Once true the
 * card never comes back; the user can still enable reminders from Settings.
 */
export async function getReminderPromptDismissed(): Promise<boolean> {
  try {
    const savedPreference = await getItem(dreamerPreferenceStorageKeys.reminderPromptDismissed);
    if (savedPreference) {
      return JSON.parse(savedPreference) === true;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve reminder prompt state:', error);
    }
  }
  return false;
}

export async function saveReminderPromptDismissed(dismissed: boolean): Promise<void> {
  try {
    await setItem(dreamerPreferenceStorageKeys.reminderPromptDismissed, JSON.stringify(dismissed));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save reminder prompt state:', error);
    }
    throw new Error('Failed to save reminder prompt state');
  }
}

/**
 * Whether the "analysis may be outdated" banner on a dream was closed. Once true it
 * never comes back; the next-step card still offers the update.
 */
export async function getStaleAnalysisBannerDismissed(): Promise<boolean> {
  try {
    const savedPreference = await getItem(dreamerPreferenceStorageKeys.staleAnalysisBannerDismissed);
    if (savedPreference) {
      return JSON.parse(savedPreference) === true;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve stale analysis banner state:', error);
    }
  }
  return false;
}

export async function saveStaleAnalysisBannerDismissed(dismissed: boolean): Promise<void> {
  try {
    await setItem(dreamerPreferenceStorageKeys.staleAnalysisBannerDismissed, JSON.stringify(dismissed));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save stale analysis banner state:', error);
    }
    throw new Error('Failed to save stale analysis banner state');
  }
}

export async function getRecordingVoiceHintCompleted(actorScope?: string | null): Promise<boolean> {
  try {
    const savedFlag = await getItem(scopedStorageKey(dreamerPreferenceStorageKeys.recordingVoiceHintCompleted, actorScope));
    if (savedFlag) {
      return JSON.parse(savedFlag) === true;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve recording voice hint flag:', error);
    }
  }
  return false;
}

export async function saveRecordingVoiceHintCompleted(
  completed: boolean,
  actorScope?: string | null
): Promise<void> {
  try {
    await setItem(
      scopedStorageKey(dreamerPreferenceStorageKeys.recordingVoiceHintCompleted, actorScope),
      JSON.stringify(completed)
    );
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save recording voice hint flag:', error);
    }
    throw new Error('Failed to save recording voice hint flag');
  }
}

export async function getRitualPreference(): Promise<string | null> {
  try {
    const savedPreference = await getItem(dreamerPreferenceStorageKeys.ritualPreference);
    if (savedPreference) {
      return JSON.parse(savedPreference) as string;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve ritual preference:', error);
    }
  }
  return null;
}

export async function saveRitualPreference(preference: string): Promise<void> {
  try {
    await setItem(dreamerPreferenceStorageKeys.ritualPreference, JSON.stringify(preference));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save ritual preference:', error);
    }
    throw new Error('Failed to save ritual preference');
  }
}

export async function getRitualStepProgress(): Promise<RitualStepProgress | null> {
  try {
    const savedProgress = await getItem(dreamerPreferenceStorageKeys.ritualProgress);
    if (savedProgress) {
      return JSON.parse(savedProgress) as RitualStepProgress;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve ritual step progress:', error);
    }
  }
  return null;
}

export async function saveRitualStepProgress(progress: RitualStepProgress): Promise<void> {
  try {
    await setItem(dreamerPreferenceStorageKeys.ritualProgress, JSON.stringify(progress));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save ritual step progress:', error);
    }
    throw new Error('Failed to save ritual step progress');
  }
}

export async function getLastSeenReleaseNotesVersion(): Promise<string | null> {
  try {
    const savedVersion = await getItem(dreamerPreferenceStorageKeys.lastSeenReleaseNotesVersion);
    if (!savedVersion) return null;
    const parsed = JSON.parse(savedVersion) as unknown;
    return typeof parsed === 'string' && parsed.length > 0 ? parsed : null;
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve release notes version:', error);
    }
    return null;
  }
}

export async function saveLastSeenReleaseNotesVersion(version: string): Promise<void> {
  try {
    await setItem(dreamerPreferenceStorageKeys.lastSeenReleaseNotesVersion, JSON.stringify(version));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save release notes version:', error);
    }
    throw new Error('Failed to save release notes version');
  }
}

export async function getPendingRecordingNotification(): Promise<'/recording' | null> {
  const serialized = await getItem(dreamerPreferenceStorageKeys.pendingRecordingNotification);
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
    // Corrupted notification intents are ignored and cleaned up by the caller.
  }
  return null;
}

export async function savePendingRecordingNotification(url: '/recording'): Promise<void> {
  await setItem(
    dreamerPreferenceStorageKeys.pendingRecordingNotification,
    JSON.stringify({ url, queuedAt: Date.now() })
  );
}

export async function clearPendingRecordingNotification(): Promise<void> {
  await removeItem(dreamerPreferenceStorageKeys.pendingRecordingNotification);
}
