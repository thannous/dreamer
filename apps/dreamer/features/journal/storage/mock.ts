/** Mock of the Journal's storage, with the predefined dreams of mock mode. */
import { scopedStorageKey, storageKeys } from '@/shared/storage/schema';
import { journalStorageKeys } from '@/apps/dreamer/features/journal/storage/storageSchema';
import type {
  DreamAnalysis,
  DreamListReadResult,
  DreamMutation,
  GuestDreamMigrationOwner,
  PendingImageJob,
} from '@/apps/dreamer/core/types';
import { migrateLegacyDreamMutation } from '@/apps/dreamer/core/dream/utils';
import { parsePendingDreamMutationsPayload } from '@/apps/dreamer/features/journal/sync/mutationPayload';
import { reportSyncQueueClearedWithPending } from '@/apps/dreamer/features/journal/sync/observability';
import { getPredefinedDreamsWithTimestamps } from '@/apps/dreamer/core/mock-data/predefinedDreams';
import { getMockItem, mockStorage, setMockItem } from '@/shared/storage/mockDeviceStore';

let dreamsPreloaded = false;
let shouldPreloadDreams = false;

export function setPreloadDreamsEnabled(enabled: boolean): void {
  shouldPreloadDreams = enabled;
  if (!enabled) {
    dreamsPreloaded = false;
    delete mockStorage[storageKeys.dreams];
  }
  console.log('[MOCK STORAGE] Dream preloading', enabled ? 'enabled' : 'disabled');
}

export function preloadDreamsNow(): void {
  if (!shouldPreloadDreams) {
    console.log('[MOCK STORAGE] Skipping preload because it is disabled');
    return;
  }
  ensureDreamsPreloaded();
}

/** Dev-only break-ui toggle: replace the journal with the selected dataset, keeping everything else. */
export function reseedPredefinedDreams(): void {
  dreamsPreloaded = false;
  delete mockStorage[storageKeys.dreams];
  ensureDreamsPreloaded();
}

/**
 * Pre-load predefined dreams on first access
 */
function ensureDreamsPreloaded(): void {
  if (dreamsPreloaded || !shouldPreloadDreams) return;

  console.log('[MOCK STORAGE] Pre-loading predefined dreams...');
  const predefinedDreams = getPredefinedDreamsWithTimestamps();
  mockStorage[storageKeys.dreams] = JSON.stringify(predefinedDreams);
  dreamsPreloaded = true;
  console.log(`[MOCK STORAGE] Loaded ${predefinedDreams.length} predefined dreams`);
}

/**
 * Mock get saved dreams
 * Returns predefined dreams on first load, then returns saved state
 */
export async function getSavedDreams(): Promise<DreamListReadResult> {
  console.log('[MOCK STORAGE] getSavedDreams called');
  ensureDreamsPreloaded();

  try {
    const savedDreams = await getMockItem(storageKeys.dreams);
    if (savedDreams !== null) {
      const dreams = JSON.parse(savedDreams) as DreamAnalysis[];
      const sorted = dreams.sort((a, b) => b.id - a.id);
      console.log(`[MOCK STORAGE] Returning ${sorted.length} dreams`);
      return { status: 'loaded', value: sorted };
    }
    return { status: 'absent' };
  } catch {
    console.error('[MOCK STORAGE] Failed to retrieve dreams');
    return { status: 'error' };
  }
}

export async function saveDreams(dreams: DreamAnalysis[]): Promise<void> {
  console.log(`[MOCK STORAGE] saveDreams called with ${dreams.length} dreams`);
  try {
    await setMockItem(storageKeys.dreams, JSON.stringify(dreams));
    console.log('[MOCK STORAGE] Dreams saved successfully');
  } catch {
    console.error('[MOCK STORAGE] Failed to save dreams');
    throw new Error('Failed to persist dreams to storage');
  }
}

export async function getDreamsMigrationSynced(userId: string): Promise<boolean> {
  if (!userId) return false;
  const key = `${journalStorageKeys.dreamsMigrationSyncedPrefix}${userId}`;
  return mockStorage[key] === 'true';
}

export async function setDreamsMigrationSynced(userId: string, synced: boolean): Promise<void> {
  if (!userId) return;
  const key = `${journalStorageKeys.dreamsMigrationSyncedPrefix}${userId}`;
  mockStorage[key] = synced ? 'true' : 'false';
}

export async function getGuestDreamMigrationOwner(): Promise<GuestDreamMigrationOwner | null> {
  const raw = mockStorage[journalStorageKeys.guestDreamMigrationOwner];
  return raw ? JSON.parse(raw) as GuestDreamMigrationOwner : null;
}

export async function setGuestDreamMigrationOwner(owner: GuestDreamMigrationOwner | null): Promise<void> {
  mockStorage[journalStorageKeys.guestDreamMigrationOwner] = owner ? JSON.stringify(owner) : '';
}

export async function getCachedRemoteDreams(
  userScope?: string | null
): Promise<DreamListReadResult> {
  console.log('[MOCK STORAGE] getCachedRemoteDreams called');
  try {
    const scopedKey = scopedStorageKey(storageKeys.remoteDreamsCache, userScope);
    const cached = mockStorage[scopedKey];
    if (cached !== undefined) {
      const parsed = JSON.parse(cached) as unknown;
      return Array.isArray(parsed)
        ? { status: 'loaded', value: parsed as DreamAnalysis[] }
        : { status: 'error' };
    }
  } catch {
    console.error('[MOCK STORAGE] Failed to read cached remote dreams');
    return { status: 'error' };
  }
  return { status: 'absent' };
}

export async function saveCachedRemoteDreams(
  dreams: DreamAnalysis[],
  userScope?: string | null
): Promise<void> {
  console.log('[MOCK STORAGE] saveCachedRemoteDreams called with', dreams.length, 'dreams');
  try {
    mockStorage[scopedStorageKey(storageKeys.remoteDreamsCache, userScope)] = JSON.stringify(dreams);
    if (userScope) {
      delete mockStorage[storageKeys.remoteDreamsCache];
    }
  } catch {
    console.error('[MOCK STORAGE] Failed to cache remote dreams');
    throw new Error('Failed to cache remote dreams');
  }
}

export async function clearRemoteDreamStorage(userScope?: string | null): Promise<void> {
  try {
    const scopedMutations = parsePendingDreamMutationsPayload(
      mockStorage[scopedStorageKey(storageKeys.dreamMutations, userScope)],
      userScope
    );
    const legacyMutations =
      userScope != null
        ? parsePendingDreamMutationsPayload(mockStorage[storageKeys.dreamMutations], userScope)
        : [];
    const deduped = new Map<string, DreamMutation>();
    for (const mutation of scopedMutations) {
      deduped.set(mutation.id, mutation);
    }
    for (const mutation of legacyMutations) {
      deduped.set(mutation.id, mutation);
    }
    if (deduped.size > 0) {
      reportSyncQueueClearedWithPending({
        mutations: Array.from(deduped.values()),
        reason: 'clear_remote_dream_storage_mock',
        userScope,
      });
    }
  } catch {
    console.error('[MOCK STORAGE] Failed to inspect pending mutations before clearing');
  }

  delete mockStorage[scopedStorageKey(storageKeys.remoteDreamsCache, userScope)];
  delete mockStorage[scopedStorageKey(storageKeys.dreamMutations, userScope)];
  if (userScope) {
    delete mockStorage[storageKeys.remoteDreamsCache];
    delete mockStorage[storageKeys.dreamMutations];
  }
}

export async function getPendingDreamMutations(userScope?: string | null): Promise<DreamMutation[]> {
  console.log('[MOCK STORAGE] getPendingDreamMutations called');
  try {
    const scopedKey = scopedStorageKey(storageKeys.dreamMutations, userScope);
    return parsePendingDreamMutationsPayload(mockStorage[scopedKey], userScope);
  } catch {
    console.error('[MOCK STORAGE] Failed to read pending dream mutations');
    throw new Error('Failed to read pending dream mutations');
  }
}

export async function savePendingDreamMutations(
  mutations: DreamMutation[],
  userScope?: string | null
): Promise<void> {
  console.log('[MOCK STORAGE] savePendingDreamMutations called with', mutations.length, 'mutations');
  try {
    const effectiveUserScope = userScope || 'user:unknown';
    const normalized = mutations.map((mutation) =>
      mutation.version === 1
        ? mutation
        : migrateLegacyDreamMutation(mutation as unknown as Record<string, unknown>, effectiveUserScope) ?? mutation
    );
    mockStorage[scopedStorageKey(storageKeys.dreamMutations, userScope)] = JSON.stringify(normalized);
    if (userScope) {
      delete mockStorage[storageKeys.dreamMutations];
    }
  } catch {
    console.error('[MOCK STORAGE] Failed to save pending dream mutations');
    throw new Error('Failed to save pending dream mutations');
  }
}

export async function getPendingImageJobs(): Promise<PendingImageJob[]> {
  console.log('[MOCK STORAGE] getPendingImageJobs called');
  try {
    const pending = mockStorage[journalStorageKeys.imageJobs];
    if (pending) {
      return JSON.parse(pending) as PendingImageJob[];
    }
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to read pending image jobs:', error);
  }
  return [];
}

export async function savePendingImageJobs(jobs: PendingImageJob[]): Promise<void> {
  console.log('[MOCK STORAGE] savePendingImageJobs called with', jobs.length, 'jobs');
  try {
    mockStorage[journalStorageKeys.imageJobs] = JSON.stringify(jobs);
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to save pending image jobs:', error);
    throw new Error('Failed to save pending image jobs');
  }
}

/**
 * Utility function to reset mock storage (useful for testing)
 */
export function resetMockStorage(): void {
  console.log('[MOCK STORAGE] Resetting all mock storage');
  Object.keys(mockStorage).forEach(key => delete mockStorage[key]);
  dreamsPreloaded = false;
}
