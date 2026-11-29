/** The in-memory device store of mock mode, with its opt-in dogfood persistence. One copy for every mock. */
import { isMockDogfoodPersistenceEnabled } from '@/shared/platform/env';

export const mockStorage: Record<string, string> = {};

const MOCK_DOGFOOD_STORAGE_PREFIX = 'noctalia_mock_dogfood_v1:';

// Dogfood persistence is opt-in and namespaced away from real account data.
export async function getMockItem(key: string): Promise<string | null> {
  if (!isMockDogfoodPersistenceEnabled()) return mockStorage[key] ?? null;
  const { default: AsyncStorage } = await import('@react-native-async-storage/async-storage');
  return (await AsyncStorage.getItem(`${MOCK_DOGFOOD_STORAGE_PREFIX}${key}`)) ?? mockStorage[key] ?? null;
}

export async function setMockItem(key: string, value: string): Promise<void> {
  if (isMockDogfoodPersistenceEnabled()) {
    const { default: AsyncStorage } = await import('@react-native-async-storage/async-storage');
    await AsyncStorage.setItem(`${MOCK_DOGFOOD_STORAGE_PREFIX}${key}`, value);
  }
  mockStorage[key] = value;
}

/** Clear only the persisted dogfood namespace; real app storage is untouched. */
export async function clearMockDogfoodStorage(): Promise<void> {
  const { default: AsyncStorage } = await import('@react-native-async-storage/async-storage');
  const keys = (await AsyncStorage.getAllKeys())
    .filter(key => key.startsWith(MOCK_DOGFOOD_STORAGE_PREFIX));
  if (keys.length > 0) {
    await AsyncStorage.multiRemove(keys);
  }
}

/** Empties the in-memory store. The dogfood copy is cleared by clearMockDogfoodStorage. */
export function resetMockDeviceStore(): void {
  Object.keys(mockStorage).forEach((key) => delete mockStorage[key]);
}
