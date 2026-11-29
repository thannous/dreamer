import type { LanguagePreference } from '@/shared/i18n/types';
import type { ThemePreference } from '@/shared/design/types';

/**
 * Device storage keys both apps use. A key only one app reads or writes is declared by its
 * owner (for Dreamer: apps/dreamer/core/preferences, features/journal/storage and
 * features/capture/draftStorage, each in its storageSchema.ts). Key strings never change:
 * they are the users' data.
 *
 * dreams, remoteDreamsCache and dreamMutations belong to Dreamer's Journal but stay here
 * because shared/storage/deviceStore.ts gives them the large-payload path (FILE_BACKED_KEYS).
 */
export const storageKeys = {
  dreams: 'gemini_dream_journal_dreams',
  remoteDreamsCache: 'gemini_dream_journal_remote_dreams_cache',
  dreamMutations: 'gemini_dream_journal_pending_mutations',
  themePreference: 'gemini_dream_journal_theme_preference',
  languagePreference: 'gemini_dream_journal_language_preference',
  firstLaunchCompleted: 'gemini_dream_journal_first_launch_completed',
  onboardingState: 'gemini_dream_journal_onboarding_state_v2',
  onboardingGuestClaimedBy: 'gemini_dream_journal_onboarding_guest_claimed_by_v2',
  authReturn: 'gemini_dream_journal_auth_return_v1',
};

export const scopedStorageKey = (baseKey: string, userScope?: string | null): string =>
  userScope ? `${baseKey}:${userScope}` : baseKey;

export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'dynamic';
export const DEFAULT_LANGUAGE_PREFERENCE: LanguagePreference = 'auto';
