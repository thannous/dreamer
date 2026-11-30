import { Platform } from 'react-native';
import { isMockModeEnabled } from '@/shared/platform/env';

import * as mock from './mock';
import * as real from './real';

/**
 * The Journal's data on the device: saved dreams, the remote cache, the sync queue, image jobs and migrations.
 * Mock mode (EXPO_PUBLIC_MOCK_MODE) keeps them in memory; release builds leave the mock out
 * (scripts/metro-native-stubs.js). Typing the choice from the real module makes the mock keep
 * the same functions.
 */
const storage: Omit<typeof real, 'getServerDreamCheckpoint' | 'saveServerDreamCheckpoint' | 'commitWebGuestDreams'> = isMockModeEnabled() ? mock : real;

export const commitWebGuestDreams = Platform.OS === 'web' && !isMockModeEnabled() ? real.commitWebGuestDreams : undefined;
export const getSavedDreams = storage.getSavedDreams;
export const saveDreams = storage.saveDreams;
export const getDreamsMigrationSynced = storage.getDreamsMigrationSynced;
export const setDreamsMigrationSynced = storage.setDreamsMigrationSynced;
export const getGuestDreamMigrationOwner = storage.getGuestDreamMigrationOwner;
export const setGuestDreamMigrationOwner = storage.setGuestDreamMigrationOwner;
export const getCachedRemoteDreams = storage.getCachedRemoteDreams;
export const saveCachedRemoteDreams = storage.saveCachedRemoteDreams;
export const clearRemoteDreamStorage = storage.clearRemoteDreamStorage;
export const getPendingDreamMutations = storage.getPendingDreamMutations;
export const savePendingDreamMutations = storage.savePendingDreamMutations;
export const getPendingImageJobs = storage.getPendingImageJobs;
export const savePendingImageJobs = storage.savePendingImageJobs;

// Checkpoints are an optional real-sync optimization, never mock journal state.
export const getServerDreamCheckpoint = real.getServerDreamCheckpoint;
export const saveServerDreamCheckpoint = real.saveServerDreamCheckpoint;
