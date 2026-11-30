import AsyncStorage from '@react-native-async-storage/async-storage';

import { getAnalyzedDreamCount, getExploredDreamCount, isDreamAnalyzed, isDreamExplored } from '@/apps/dreamer/features/journal/usage';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { getSavedDreams } from '@/apps/dreamer/features/journal/storage';
import { requireReadableDreams } from '@/apps/dreamer/features/journal/storage/storageRead';
import { countAiGeneratedImages, isAiGeneratedImage } from './imageUsage';

type MockQuotaState = {
  analysisCount: number;
  explorationCount: number;
  imageCount: number;
  analyzedDreamIds: number[];
  exploredDreamIds: number[];
  imagedDreamIds: number[];
  guestBonusDreamId?: number;
};

const STORAGE_KEY = 'mock_quota_events_v1';
const MIGRATION_KEY = 'mock_quota_events_migrated_v1';
const DEFAULT_STATE: MockQuotaState = {
  analysisCount: 0,
  explorationCount: 0,
  imageCount: 0,
  analyzedDreamIds: [],
  exploredDreamIds: [],
  imagedDreamIds: [],
};

let cache: { state: MockQuotaState; expiresAt: number } | null = null;
const CACHE_TTL = 15_000;

const safeParseState = (raw: string | null): MockQuotaState => {
  if (!raw) return DEFAULT_STATE;
  try {
    const parsed = JSON.parse(raw) as Partial<MockQuotaState>;
    return {
      analysisCount: typeof parsed.analysisCount === 'number' ? parsed.analysisCount : 0,
      explorationCount: typeof parsed.explorationCount === 'number' ? parsed.explorationCount : 0,
      imageCount: typeof parsed.imageCount === 'number' ? parsed.imageCount : 0,
      analyzedDreamIds: Array.isArray(parsed.analyzedDreamIds) ? parsed.analyzedDreamIds : [],
      exploredDreamIds: Array.isArray(parsed.exploredDreamIds) ? parsed.exploredDreamIds : [],
      imagedDreamIds: Array.isArray(parsed.imagedDreamIds) ? parsed.imagedDreamIds : [],
      guestBonusDreamId: typeof parsed.guestBonusDreamId === 'number' ? parsed.guestBonusDreamId : undefined,
    };
  } catch {
    return DEFAULT_STATE;
  }
};

function mergeIds(existing: number[], incoming: number[]): number[] {
  const merged = new Set<number>(existing);
  incoming.forEach((id) => merged.add(id));
  return Array.from(merged);
}

async function syncWithDreams(state: MockQuotaState): Promise<MockQuotaState> {
  const dreams = requireReadableDreams(await getSavedDreams());
  const analysisFromDreams = getAnalyzedDreamCount(dreams);
  const explorationFromDreams = getExploredDreamCount(dreams);

  const analyzedIds = dreams
    .filter((dream) => isDreamAnalyzed(dream))
    .map((dream) => dream.id);
  const exploredIds = dreams
    .filter((dream) => isDreamExplored(dream))
    .map((dream) => dream.id);
  const imagedIds = dreams
    .filter((dream) => isAiGeneratedImage(dream))
    .map((dream) => dream.id);
  const imageFromDreams = countAiGeneratedImages(dreams);

  const next: MockQuotaState = {
    ...state,
    analysisCount: Math.max(state.analysisCount, analysisFromDreams),
    explorationCount: Math.max(state.explorationCount, explorationFromDreams),
    imageCount: Math.max(state.imageCount, imageFromDreams),
    analyzedDreamIds: mergeIds(state.analyzedDreamIds, analyzedIds),
    exploredDreamIds: mergeIds(state.exploredDreamIds, exploredIds),
    imagedDreamIds: mergeIds(state.imagedDreamIds, imagedIds),
  };

  const changed =
    next.analysisCount !== state.analysisCount ||
    next.explorationCount !== state.explorationCount ||
    next.imageCount !== state.imageCount ||
    next.analyzedDreamIds.length !== state.analyzedDreamIds.length ||
    next.exploredDreamIds.length !== state.exploredDreamIds.length ||
    next.imagedDreamIds.length !== state.imagedDreamIds.length;

  if (changed) {
    await saveState(next);
  }

  return next;
}

async function loadState(): Promise<MockQuotaState> {
  if (cache && cache.expiresAt > Date.now()) {
    return cache.state;
  }

  let raw: string | null = null;
  try {
    raw = await AsyncStorage.getItem(STORAGE_KEY);
  } catch (error) {
    if (__DEV__) {
      console.warn('[MockQuota] Failed to read quota state, using defaults', error);
    }
  }
  const state = await syncWithDreams(safeParseState(raw));
  cache = { state, expiresAt: Date.now() + CACHE_TTL };
  return state;
}

async function saveState(state: MockQuotaState): Promise<void> {
  cache = { state, expiresAt: Date.now() + CACHE_TTL };
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    if (__DEV__) {
      console.warn('[MockQuota] Failed to persist quota state', error);
    }
  }
}

export async function resetMockQuotaEvents(): Promise<void> {
  cache = null;
  try {
    await AsyncStorage.multiRemove([STORAGE_KEY, MIGRATION_KEY]);
  } catch (error) {
    if (__DEV__) {
      console.warn('[MockQuota] Failed to clear quota state', error);
    }
  }
}

async function migrateFromDreamsIfNeeded(): Promise<void> {
  try {
    const migrated = await AsyncStorage.getItem(MIGRATION_KEY);
    if (migrated) return;
  } catch (error) {
    if (__DEV__) {
      console.warn('[MockQuota] Failed to read migration key, continuing without persistence', error);
    }
  }

  const dreams = requireReadableDreams(await getSavedDreams());
  const analysisCount = getAnalyzedDreamCount(dreams);
  const explorationCount = getExploredDreamCount(dreams);

  const analyzedDreamIds = dreams
    .filter((dream) => isDreamAnalyzed(dream))
    .map((dream) => dream.id);
  const exploredDreamIds = dreams
    .filter((dream) => isDreamExplored(dream))
    .map((dream) => dream.id);
  const imagedDreamIds = dreams
    .filter((dream) => isAiGeneratedImage(dream))
    .map((dream) => dream.id);
  const imageCount = countAiGeneratedImages(dreams);

  const next: MockQuotaState = {
    analysisCount,
    explorationCount,
    imageCount,
    analyzedDreamIds,
    exploredDreamIds,
    imagedDreamIds,
  };

  await saveState(next);
  try {
    await AsyncStorage.setItem(MIGRATION_KEY, 'true');
  } catch (error) {
    if (__DEV__) {
      console.warn('[MockQuota] Failed to persist migration key', error);
    }
  }
}

export async function getMockAnalysisCount(guest = false): Promise<number> {
  await migrateFromDreamsIfNeeded();
  const state = await loadState();
  return guest && state.guestBonusDreamId !== undefined ? state.analysisCount - 1 : state.analysisCount;
}

export async function getMockExplorationCount(): Promise<number> {
  await migrateFromDreamsIfNeeded();
  const state = await loadState();
  return state.explorationCount;
}

export async function getMockImageCount(guest = false): Promise<number> {
  await migrateFromDreamsIfNeeded();
  const state = await loadState();
  const usedBonus = guest && state.guestBonusDreamId !== undefined && state.imagedDreamIds.includes(state.guestBonusDreamId);
  return usedBonus ? state.imageCount - 1 : state.imageCount;
}

export async function isDreamAnalyzedMock(dreamId?: number): Promise<boolean> {
  if (!dreamId) return false;
  await migrateFromDreamsIfNeeded();
  const state = await loadState();
  return state.analyzedDreamIds.includes(dreamId);
}

export async function isDreamExploredMock(dreamId?: number): Promise<boolean> {
  if (!dreamId) return false;
  await migrateFromDreamsIfNeeded();
  const state = await loadState();
  return state.exploredDreamIds.includes(dreamId);
}

export async function markMockAnalysis(dream?: Pick<DreamAnalysis, 'id'>, guest = false): Promise<number> {
  await migrateFromDreamsIfNeeded();
  const state = await loadState();
  const dreamId = dream?.id;

  const alreadyCounted = dreamId !== undefined && state.analyzedDreamIds.includes(dreamId);
  const firstGuestDream = guest && dreamId !== undefined && state.guestBonusDreamId === undefined
    && state.analysisCount === (alreadyCounted ? 1 : 0);
  if (alreadyCounted && !firstGuestDream) return state.analysisCount;

  const updated: MockQuotaState = {
    ...state,
    ...(firstGuestDream ? { guestBonusDreamId: dreamId } : {}),
    analysisCount: state.analysisCount + (alreadyCounted ? 0 : 1),
    analyzedDreamIds: dreamId && !alreadyCounted
      ? [...state.analyzedDreamIds, dreamId]
      : state.analyzedDreamIds,
  };

  await saveState(updated);
  return updated.analysisCount;
}

export async function markMockExploration(dream?: Pick<DreamAnalysis, 'id'>): Promise<number> {
  await migrateFromDreamsIfNeeded();
  const state = await loadState();
  const dreamId = dream?.id;

  if (dreamId && state.exploredDreamIds.includes(dreamId)) {
    return state.explorationCount;
  }

  const updated: MockQuotaState = {
    ...state,
    explorationCount: state.explorationCount + 1,
    exploredDreamIds: dreamId
      ? [...state.exploredDreamIds, dreamId]
      : state.exploredDreamIds,
  };

  await saveState(updated);
  return updated.explorationCount;
}

export async function markMockImage(dream?: Pick<DreamAnalysis, 'id'>): Promise<number> {
  await migrateFromDreamsIfNeeded();
  const state = await loadState();
  const dreamId = dream?.id;

  if (dreamId && state.imagedDreamIds.includes(dreamId)) {
    return state.imageCount;
  }

  const updated: MockQuotaState = {
    ...state,
    imageCount: state.imageCount + 1,
    imagedDreamIds: dreamId
      ? [...state.imagedDreamIds, dreamId]
      : state.imagedDreamIds,
  };

  await saveState(updated);
  return updated.imageCount;
}

export function invalidateMockQuotaCache(): void {
  cache = null;
}
