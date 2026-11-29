import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  hydrateDreamRecallAssistantState,
  serializeDreamRecallAssistantState,
  type DreamRecallAssistantState,
} from '@/apps/dreamer/features/capture/recall/assistant';

const KEY_PREFIX = 'dream_recall_assistant:';

function assertDreamId(dreamId: string): string {
  if (typeof dreamId !== 'string' || dreamId.trim().length === 0) {
    throw new Error('dreamId is required for dream recall assistant storage.');
  }
  return dreamId;
}

export function getKey(dreamId: string): string {
  return `${KEY_PREFIX}${assertDreamId(dreamId)}`;
}

export async function load(dreamId: string): Promise<DreamRecallAssistantState | null> {
  const key = getKey(dreamId);
  const raw = await AsyncStorage.getItem(key);
  if (raw === null) return null;

  const hydrated = hydrateDreamRecallAssistantState(raw);
  if (!hydrated.ok) {
    throw new Error(`Cannot restore dream recall assistant: ${hydrated.reason}.`);
  }
  if (hydrated.state.dreamId !== dreamId) throw new Error('Dream recall assistant identity mismatch.');
  return hydrated.state;
}

export async function save(state: DreamRecallAssistantState): Promise<void> {
  const key = getKey(state.dreamId);
  await AsyncStorage.setItem(key, serializeDreamRecallAssistantState(state));
}

export async function remove(dreamId: string): Promise<void> {
  await AsyncStorage.removeItem(getKey(dreamId));
}

/**
 * Removes every recall draft kept for one account. A draft holds the dream's
 * transcript and each question and answer, so it must not outlive the account.
 */
export async function removeAllForAccount(accountId: string): Promise<void> {
  const prefix = `${KEY_PREFIX}${accountId}:`;
  const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(prefix));
  if (keys.length > 0) await AsyncStorage.multiRemove(keys);
}
