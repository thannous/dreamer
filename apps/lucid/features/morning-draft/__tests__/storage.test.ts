import {
  clearLucidMorningDraft,
  getLucidMorningDraftStorageKey,
  loadLucidMorningDraft,
  moveLucidMorningDraft,
  saveLucidMorningDraft,
} from '@/apps/lucid/features/morning-draft/storage';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => void values.set(key, value),
    removeItem: async (key: string) => void values.delete(key),
  };
}

const DRAFT = { recallText: 'A staircase in the sea', notes: 'Woke at five', writtenAt: 1_798_000_000_000 };

describe('morning draft storage', () => {
  it('returns the typed words for the same account only', async () => {
    const storage = memoryStorage();
    await expect(loadLucidMorningDraft('guest', storage)).resolves.toBeNull();
    await saveLucidMorningDraft('guest', DRAFT, storage);
    await expect(loadLucidMorningDraft('guest', storage)).resolves.toEqual(DRAFT);
    await expect(loadLucidMorningDraft('user:a', storage)).resolves.toBeNull();
  });

  it('leaves nothing on the phone once the fields are emptied or the draft is cleared', async () => {
    const storage = memoryStorage();
    await saveLucidMorningDraft('guest', DRAFT, storage);
    await saveLucidMorningDraft('guest', { ...DRAFT, recallText: '  ', notes: '' }, storage);
    expect(storage.values.size).toBe(0);
    await saveLucidMorningDraft('guest', DRAFT, storage);
    await clearLucidMorningDraft('guest', storage);
    expect(storage.values.size).toBe(0);
  });

  it('drops a damaged draft instead of blocking the morning screen', async () => {
    const storage = memoryStorage();
    storage.values.set(getLucidMorningDraftStorageKey('guest'), JSON.stringify({ version: 1, userScope: 'guest', ...DRAFT, writtenAt: 'monday' }));
    await expect(loadLucidMorningDraft('guest', storage)).resolves.toBeNull();
  });

  it('moves guest words into the account', async () => {
    const storage = memoryStorage();
    await saveLucidMorningDraft('guest', DRAFT, storage);
    await moveLucidMorningDraft('guest', 'user:a', storage);
    await expect(loadLucidMorningDraft('user:a', storage)).resolves.toEqual(DRAFT);
    await expect(loadLucidMorningDraft('guest', storage)).resolves.toBeNull();
  });

  it('never overwrites a draft that already waits in the account', async () => {
    const storage = memoryStorage();
    const waiting = { recallText: 'A forest', notes: '', writtenAt: 1_797_000_000_000 };
    await saveLucidMorningDraft('guest', DRAFT, storage);
    await saveLucidMorningDraft('user:a', waiting, storage);
    await moveLucidMorningDraft('guest', 'user:a', storage);
    await expect(loadLucidMorningDraft('user:a', storage)).resolves.toEqual(waiting);
    await expect(loadLucidMorningDraft('guest', storage)).resolves.toEqual(DRAFT);
  });
});
