import { isMockModeEnabled } from '@/shared/platform/env';

import * as mock from './mock';
import * as real from './real';

/**
 * The capture draft: the transcript being dictated or typed, kept until the dream is saved.
 * Mock mode (EXPO_PUBLIC_MOCK_MODE) keeps them in memory; release builds leave the mock out
 * (scripts/metro-native-stubs.js). Typing the choice from the real module makes the mock keep
 * the same functions.
 */
const storage: typeof real = isMockModeEnabled() ? mock : real;

export const getSavedTranscript = storage.getSavedTranscript;
export const getRecordingDraft = storage.getRecordingDraft;
export const saveTranscript = storage.saveTranscript;
export const clearSavedTranscript = storage.clearSavedTranscript;
