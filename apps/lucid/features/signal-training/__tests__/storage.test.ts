import {
  clearLucidSignalTrainingState,
  getLucidSignalTrainingStorageKey,
  loadLucidSignalTrainingCompletedAt,
  saveLucidSignalTrainingCompletedAt,
} from '@/apps/lucid/features/signal-training/storage';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => void values.set(key, value),
    removeItem: async (key: string) => void values.delete(key),
  };
}

describe('signal training storage', () => {
  it('keeps the last completion per account and clears only that account', async () => {
    const storage = memoryStorage();
    await expect(loadLucidSignalTrainingCompletedAt('guest', storage)).resolves.toBeNull();
    await saveLucidSignalTrainingCompletedAt('guest', 10, storage);
    await saveLucidSignalTrainingCompletedAt('user:a', 20, storage);
    await clearLucidSignalTrainingState('guest', storage);
    await expect(loadLucidSignalTrainingCompletedAt('guest', storage)).resolves.toBeNull();
    await expect(loadLucidSignalTrainingCompletedAt('user:a', storage)).resolves.toBe(20);
  });

  it('falls back to the full guidance when the stored value is damaged', async () => {
    const storage = memoryStorage();
    const key = getLucidSignalTrainingStorageKey('guest');
    storage.values.set(key, JSON.stringify({ version: 1, userScope: 'guest', lastCompletedAt: 'yesterday' }));
    await expect(loadLucidSignalTrainingCompletedAt('guest', storage)).resolves.toBeNull();
    expect(storage.values.has(key)).toBe(false);
  });
});
