/** The preferences Dreamer and Lucid both keep on the device, on the shared device store. */
import {
  DEFAULT_LANGUAGE_PREFERENCE,
  DEFAULT_THEME_PREFERENCE,
  scopedStorageKey,
  storageKeys,
} from '@/shared/storage/schema';
import { getItem, setItem } from '@/shared/storage/deviceStore';
import type { LanguagePreference } from '@/shared/i18n/types';
import type { ThemePreference } from '@/shared/design/types';

export async function getThemePreference(): Promise<ThemePreference> {
  try {
    const savedPreference = await getItem(storageKeys.themePreference);
    if (savedPreference) {
      return JSON.parse(savedPreference) as ThemePreference;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve theme preference:', error);
    }
  }
  return DEFAULT_THEME_PREFERENCE;
}

export async function saveThemePreference(preference: ThemePreference): Promise<void> {
  try {
    await setItem(storageKeys.themePreference, JSON.stringify(preference));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save theme preference:', error);
    }
    throw new Error('Failed to save theme preference');
  }
}

export async function getLanguagePreference(): Promise<LanguagePreference> {
  try {
    const savedPreference = await getItem(storageKeys.languagePreference);
    if (savedPreference) {
      return JSON.parse(savedPreference) as LanguagePreference;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve language preference:', error);
    }
  }
  return DEFAULT_LANGUAGE_PREFERENCE;
}

export async function saveLanguagePreference(preference: LanguagePreference): Promise<void> {
  try {
    await setItem(storageKeys.languagePreference, JSON.stringify(preference));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save language preference:', error);
    }
    throw new Error('Failed to save language preference');
  }
}

export async function getFirstLaunchCompleted(): Promise<boolean> {
  try {
    const savedFlag = await getItem(storageKeys.firstLaunchCompleted);
    if (savedFlag) {
      return JSON.parse(savedFlag) as boolean;
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to retrieve first launch flag:', error);
    }
  }
  return false;
}

export async function saveFirstLaunchCompleted(completed: boolean): Promise<void> {
  try {
    await setItem(storageKeys.firstLaunchCompleted, JSON.stringify(completed));
  } catch (error) {
    if (__DEV__) {
      console.error('Failed to save first launch flag:', error);
    }
    throw new Error('Failed to save first launch flag');
  }
}

/**
 * Low-level storage for the versioned onboarding state machine.
 *
 * Validation and migration intentionally live in apps/dreamer/features/onboarding/state so both
 * real and mock storage follow the exact same state rules.
 */
export async function getOnboardingStateSnapshot(actorScope: string): Promise<string | null> {
  return getItem(scopedStorageKey(storageKeys.onboardingState, actorScope));
}

export async function saveOnboardingStateSnapshot(
  actorScope: string,
  serializedState: string
): Promise<void> {
  await setItem(scopedStorageKey(storageKeys.onboardingState, actorScope), serializedState);
}

export async function getOnboardingGuestClaimedBy(): Promise<string | null> {
  const savedUserId = await getItem(storageKeys.onboardingGuestClaimedBy);
  if (!savedUserId) return null;

  try {
    const parsed = JSON.parse(savedUserId) as unknown;
    return typeof parsed === 'string' && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveOnboardingGuestClaimedBy(userId: string): Promise<void> {
  await setItem(storageKeys.onboardingGuestClaimedBy, JSON.stringify(userId));
}

export async function getPendingAuthReturn(): Promise<string | null> {
  return getItem(storageKeys.authReturn, { strict: true });
}

export async function savePendingAuthReturn(serialized: string): Promise<void> {
  await setItem(storageKeys.authReturn, serialized, { strict: true });
}
