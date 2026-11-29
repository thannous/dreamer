/** Mock of the shared preferences. */
import {
  DEFAULT_LANGUAGE_PREFERENCE,
  DEFAULT_THEME_PREFERENCE,
  scopedStorageKey,
  storageKeys,
} from '@/shared/storage/schema';
import type { LanguagePreference } from '@/shared/i18n/types';
import type { ThemePreference } from '@/shared/design/types';
import { isMockModeEnabled } from '@/shared/platform/env';
import { getMockItem, mockStorage, setMockItem } from '@/shared/storage/mockDeviceStore';

export async function getThemePreference(): Promise<ThemePreference> {
  console.log('[MOCK STORAGE] getThemePreference called');
  try {
    const savedPreference = await getMockItem(storageKeys.themePreference);
    if (savedPreference) {
      const preference = JSON.parse(savedPreference) as ThemePreference;
      console.log('[MOCK STORAGE] Returning saved theme preference:', preference);
      return preference;
    }
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to retrieve theme preference:', error);
  }
  console.log('[MOCK STORAGE] Returning default theme preference');
  return DEFAULT_THEME_PREFERENCE;
}

export async function saveThemePreference(preference: ThemePreference): Promise<void> {
  console.log('[MOCK STORAGE] saveThemePreference called:', preference);
  try {
    await setMockItem(storageKeys.themePreference, JSON.stringify(preference));
    console.log('[MOCK STORAGE] Theme preference saved');
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to save theme preference:', error);
    throw new Error('Failed to save theme preference');
  }
}

export async function getLanguagePreference(): Promise<LanguagePreference> {
  console.log('[MOCK STORAGE] getLanguagePreference called');
  try {
    const savedPreference = await getMockItem(storageKeys.languagePreference);
    if (savedPreference) {
      const preference = JSON.parse(savedPreference) as LanguagePreference;
      console.log('[MOCK STORAGE] Returning saved language preference:', preference);
      return preference;
    }
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to retrieve language preference:', error);
  }
  console.log('[MOCK STORAGE] Returning default language preference');
  return DEFAULT_LANGUAGE_PREFERENCE;
}

export async function saveLanguagePreference(preference: LanguagePreference): Promise<void> {
  console.log('[MOCK STORAGE] saveLanguagePreference called:', preference);
  try {
    await setMockItem(storageKeys.languagePreference, JSON.stringify(preference));
    console.log('[MOCK STORAGE] Language preference saved');
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to save language preference:', error);
    throw new Error('Failed to save language preference');
  }
}

export async function getFirstLaunchCompleted(): Promise<boolean> {
  console.log('[MOCK STORAGE] getFirstLaunchCompleted called');
  try {
    const savedFlag = await getMockItem(storageKeys.firstLaunchCompleted);
    if (savedFlag) {
      const completed = JSON.parse(savedFlag) as boolean;
      console.log('[MOCK STORAGE] Returning first launch flag:', completed);
      return completed;
    }
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to retrieve first launch flag:', error);
  }
  console.log('[MOCK STORAGE] No first launch flag set yet, defaulting to false');
  return false;
}

export async function saveFirstLaunchCompleted(completed: boolean): Promise<void> {
  console.log('[MOCK STORAGE] saveFirstLaunchCompleted called:', completed);
  try {
    await setMockItem(storageKeys.firstLaunchCompleted, JSON.stringify(completed));
    console.log('[MOCK STORAGE] First launch flag saved');
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to save first launch flag:', error);
    throw new Error('Failed to save first launch flag');
  }
}

export async function getOnboardingStateSnapshot(actorScope: string): Promise<string | null> {
  return getMockItem(scopedStorageKey(storageKeys.onboardingState, actorScope));
}

/**
 * Browser QA: session storage may ask the mock to refuse the next writes that would finish the
 * introduction, as a full or locked device storage would, so its error and recovery can be played.
 */
const ONBOARDING_SAVE_FAILURES_KEY = 'noctalia.mock.onboardingSaveFailures';

function refusesOnboardingSave(serializedState: string): boolean {
  if (!isMockModeEnabled()) return false;
  const session = (globalThis as { sessionStorage?: Storage }).sessionStorage;
  if (!session) return false;
  try {
    const left = Number(session.getItem(ONBOARDING_SAVE_FAILURES_KEY));
    if (!Number.isInteger(left) || left <= 0) return false;
    const status = (JSON.parse(serializedState) as { status?: unknown }).status;
    if (status !== 'completed' && status !== 'skipped') return false;
    session.setItem(ONBOARDING_SAVE_FAILURES_KEY, String(left - 1));
    return true;
  } catch {
    return false;
  }
}

export async function saveOnboardingStateSnapshot(
  actorScope: string,
  serializedState: string
): Promise<void> {
  if (refusesOnboardingSave(serializedState)) throw new Error('Mock storage refused the onboarding write');
  await setMockItem(scopedStorageKey(storageKeys.onboardingState, actorScope), serializedState);
}

export async function getOnboardingGuestClaimedBy(): Promise<string | null> {
  const saved = await getMockItem(storageKeys.onboardingGuestClaimedBy);
  if (!saved) return null;
  try {
    const parsed = JSON.parse(saved) as unknown;
    return typeof parsed === 'string' && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveOnboardingGuestClaimedBy(userId: string): Promise<void> {
  await setMockItem(storageKeys.onboardingGuestClaimedBy, JSON.stringify(userId));
}

export async function getPendingAuthReturn(): Promise<string | null> {
  return mockStorage[storageKeys.authReturn] ?? null;
}

export async function savePendingAuthReturn(serialized: string): Promise<void> {
  mockStorage[storageKeys.authReturn] = serialized;
}
