import { isMockModeEnabled } from '@/shared/platform/env';

import * as mockPreferences from './mock';
import * as realPreferences from './real';

/**
 * The preferences Dreamer and Lucid both keep on the device: theme, language, the pending
 * auth return, first launch and the onboarding state. Mock mode (EXPO_PUBLIC_MOCK_MODE)
 * keeps them in memory; release builds leave the mock out (scripts/metro-native-stubs.js).
 * Typing the choice as the real module makes the mock keep the same functions.
 */
const preferences: typeof realPreferences = isMockModeEnabled() ? mockPreferences : realPreferences;

export const getThemePreference = preferences.getThemePreference;
export const saveThemePreference = preferences.saveThemePreference;
export const getLanguagePreference = preferences.getLanguagePreference;
export const saveLanguagePreference = preferences.saveLanguagePreference;
export const getFirstLaunchCompleted = preferences.getFirstLaunchCompleted;
export const saveFirstLaunchCompleted = preferences.saveFirstLaunchCompleted;
export const getOnboardingStateSnapshot = preferences.getOnboardingStateSnapshot;
export const saveOnboardingStateSnapshot = preferences.saveOnboardingStateSnapshot;
export const getOnboardingGuestClaimedBy = preferences.getOnboardingGuestClaimedBy;
export const saveOnboardingGuestClaimedBy = preferences.saveOnboardingGuestClaimedBy;
export const getPendingAuthReturn = preferences.getPendingAuthReturn;
export const savePendingAuthReturn = preferences.savePendingAuthReturn;
