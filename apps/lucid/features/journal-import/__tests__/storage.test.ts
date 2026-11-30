import { createLucidJournalImportStorage, claimLucidJournalImportGuestCopies } from '../storage';
import { journalCopyIdentity, type JournalImportSnapshot } from '@/apps/lucid/features/journal-import/model';
import { getKeyValueStorage } from '@/shared/storage/keyValueStorage';

jest.mock('@/shared/storage/keyValueStorage', () => ({ getKeyValueStorage: jest.fn(), isNativeKeyValueStorage: () => true }));
jest.mock('@/apps/lucid/core/services/secureStorage', () => ({
  isLucidTrainerEncryptedValue: (value: string) => value.startsWith('encrypted:'),
  protectLucidTrainerStoredValue: async (key: string, value: string) => {
    if (new TextEncoder().encode(value).length > 1_500_000) throw new Error('Crypto capacity');
    // Reject broken surrogate pairs at chunk boundaries, matching UTF-8 round-trip requirements.
    if (new TextDecoder().decode(new TextEncoder().encode(value)) !== value) throw new Error('Broken Unicode');
    return `encrypted:${key.length}:${key}${value}`;
  },
  revealLucidTrainerStoredValue: async (key: string, value: string) => {
    const prefix = `encrypted:${key.length}:${key}`;
    if (!value.startsWith(prefix)) throw new Error('Wrong authenticated key');
    return value.slice(prefix.length);
  },
}));
const date = '2026-09-08T00:00:00.000Z';
function snapshot(count: number): JournalImportSnapshot {
  return { version: 1, checkpoint: { grantId: 'grant', sourceAccount: 'A', cursor: null, done: true },
    copies: Object.fromEntries(Array.from({ length: count }, (_, i) => {
      const identity = journalCopyIdentity('A', String(i));
      return [identity, { identity, sourceProduct: 'journal' as const, sourceAccount: 'A', sourceId: String(i),
        // Forty repeats keep 2501 copies above the 1.5 MB single-value crypto limit.
        sourceRevision: '00000000-0000-4000-8000-000000000001', createdAt: date, importedAt: date, text: 'Rêve 🌙 漢字'.repeat(40), edited: false, deleted: false }];
    })) };
}
function fixture() {
  const values = new Map<string, string>();
  const kv = { getItem: jest.fn(async (key: string) => values.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { values.set(key, value); }),
    removeItem: jest.fn(async (key: string) => { values.delete(key); }) };
  jest.mocked(getKeyValueStorage).mockReturnValue(kv);
  return { values, kv, adapter: createLucidJournalImportStorage() };
}
it('round trips 2501 realistic Unicode transcripts beyond the single-value crypto limit', async () => {
  const x = fixture();
  const state = snapshot(2501);
  expect(new TextEncoder().encode(JSON.stringify(state)).length).toBeGreaterThan(1_500_000);
  await x.adapter.save('guest', state, () => undefined);
  expect(await x.adapter.load('guest')).toEqual(state);
  expect([...x.values.values()].every(value => value.startsWith('encrypted:'))).toBe(true);
  expect([...x.values.keys()].some(key => key.endsWith(':pending'))).toBe(false);
});
it.each(['middle chunk', 'manifest'])('retains the previous snapshot on failed %s and cleans only owned chunks', async phase => {
  const x = fixture();
  const old = snapshot(1);
  await x.adapter.save('guest', old, () => undefined);
  await x.adapter.save('user:B', snapshot(2), () => undefined);
  const foreign = [...x.values].filter(([key]) => key.includes('user%3AB'));
  const original = x.kv.setItem.getMockImplementation()!;
  let chunk = 0;
  x.kv.setItem.mockImplementation(async (key, value) => {
    if (phase === 'middle chunk' && key.includes(':chunk:') && ++chunk === 2) throw new Error('full');
    if (phase === 'manifest' && key.endsWith(':v2')) throw new Error('full');
    await original(key, value);
  });
  await expect(x.adapter.save('guest', snapshot(2501), () => undefined)).rejects.toThrow('full');
  expect(await x.adapter.load('guest')).toEqual(old);
  expect([...x.values].filter(([key]) => key.includes('user%3AB'))).toEqual(foreign);
  expect([...x.values.keys()].filter(key => key.startsWith('noctalia_lucid_journal_copies:guest:'))).toHaveLength(2);
});
it('cancels before publishing and recovers cleanup interrupted by a storage error on next read', async () => {
  const x = fixture();
  const old = snapshot(1);
  await x.adapter.save('guest', old, () => undefined);
  let cancelled = false;
  const original = x.kv.setItem.getMockImplementation()!;
  x.kv.setItem.mockImplementation(async (key, value) => {
    await original(key, value);
    if (key.includes(':chunk:')) cancelled = true;
  });
  x.kv.removeItem.mockRejectedValueOnce(new Error('interrupted cleanup'));
  await expect(x.adapter.save('guest', snapshot(2501), () => { if (cancelled) throw new Error('cancelled'); })).rejects.toThrow('cancelled');
  expect([...x.values.keys()].some(key => key.endsWith(':pending'))).toBe(true);
  expect(await x.adapter.load('guest')).toEqual(old);
  expect([...x.values.keys()].some(key => key.endsWith(':pending'))).toBe(false);
  expect(x.values.size).toBe(2);
});
it('keeps the published generation when the manifest write committed before reporting failure', async () => {
  const x = fixture();
  await x.adapter.save('guest', snapshot(1), () => undefined);
  const original = x.kv.setItem.getMockImplementation()!;
  x.kv.setItem.mockImplementation(async (key, value) => {
    await original(key, value);
    if (key.endsWith(':v2')) throw new Error('uncertain acknowledgement');
  });
  const next = snapshot(2);
  await expect(x.adapter.save('guest', next, () => undefined)).rejects.toThrow('uncertain');
  expect(await x.adapter.load('guest')).toEqual(next);
  expect(x.values.size).toBe(2);
});
it('accepts Journal UUID revision tokens and rejects malformed or UUID source ids', async () => {
  const x = fixture();
  const revision = '3f73ab45-9a14-4db9-94a3-d24724457d9e';
  const incoming = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  const identity = journalCopyIdentity('A', '0');
  const state: JournalImportSnapshot = { version: 1, checkpoint: null, copies: {
    [identity]: { identity, sourceProduct: 'journal', sourceAccount: 'A', sourceId: '0',
      sourceRevision: revision, createdAt: date, importedAt: date, text: 'Dream', edited: true, deleted: false,
      incoming: { text: 'New', revision: incoming, createdAt: date } },
  } };
  await x.adapter.save('guest', state, () => undefined);
  expect(await x.adapter.load('guest')).toEqual(state);
  const malformed = structuredClone(state);
  malformed.copies[identity].sourceRevision = 'not-a-revision';
  expect(() => x.adapter.save('guest', malformed, () => undefined)).toThrow('Invalid stored copy');
  const empty = structuredClone(state);
  empty.copies[identity].incoming = { text: 'New', revision: '', createdAt: date };
  expect(() => x.adapter.save('guest', empty, () => undefined)).toThrow('Invalid stored copy');
  const uuidId = '3f73ab45-9a14-4db9-94a3-d24724457d9e';
  const uuidIdentity = journalCopyIdentity('A', uuidId);
  expect(() => x.adapter.save('guest', { version: 1, checkpoint: null, copies: {
    [uuidIdentity]: { identity: uuidIdentity, sourceProduct: 'journal', sourceAccount: 'A', sourceId: uuidId,
      sourceRevision: revision, createdAt: date, importedAt: date, text: 'Dream', edited: false, deleted: false },
  } }, () => undefined)).toThrow('Invalid stored copy');
});
it('serializes two adapters and fails closed on unprotected or missing chunks', async () => {
  const x = fixture();
  const second = createLucidJournalImportStorage();
  await Promise.all([x.adapter.save('guest', snapshot(1), () => undefined), second.save('guest', snapshot(2), () => undefined)]);
  expect(await x.adapter.load('guest')).toEqual(snapshot(2));
  const chunk = [...x.values.keys()].find(key => key.includes(':chunk:'))!;
  const encrypted = x.values.get(chunk)!;
  x.values.set(chunk, '{}');
  await expect(x.adapter.load('guest')).rejects.toThrow('Unprotected');
  x.values.set(chunk, encrypted);
  x.values.delete(chunk);
  await expect(x.adapter.load('guest')).rejects.toThrow('Missing import chunk');
});

it('round trips null source dates on copies and pending conflicts while retaining importedAt', async () => {
  const x = fixture();
  const state = snapshot(1);
  const copy = Object.values(state.copies)[0];
  copy.createdAt = null;
  copy.edited = true;
  copy.incoming = { text: 'Incoming', revision: '00000000-0000-4000-8000-000000000002', createdAt: null };
  await x.adapter.save('guest', state, () => undefined);
  expect(await x.adapter.load('guest')).toEqual(state);
  expect(copy.importedAt).toBe(date);
});
it('rejects non-string importedAt timestamps from persisted copies', async () => {
  const x = fixture();
  const state = snapshot(1);
  const identity = Object.keys(state.copies)[0];
  for (const importedAt of [42, [0]]) {
    const invalid = structuredClone(state);
    (invalid.copies[identity] as { importedAt: unknown }).importedAt = importedAt;
    expect(() => x.adapter.save('guest', invalid, () => undefined)).toThrow('Invalid stored copy');
  }
  await x.adapter.save('guest', state, () => undefined);
  const chunk = [...x.values.keys()].find(key => key.includes(':chunk:'))!;
  const prefix = `encrypted:${chunk.length}:${chunk}`;
  const stored = JSON.parse(x.values.get(chunk)!.slice(prefix.length)) as JournalImportSnapshot;
  const copy = stored.copies[identity] as { importedAt: unknown };
  for (const importedAt of [42, [0]]) {
    copy.importedAt = importedAt;
    x.values.set(chunk, `${prefix}${JSON.stringify(stored)}`);
    await expect(x.adapter.load('guest')).rejects.toThrow('Invalid stored copy');
  }
});

it.each([null, false, 0, '', []].map(incoming => ({ incoming })))('rejects a present non-object incoming conflict %j', async ({ incoming }) => {
  const x = fixture();
  const state = snapshot(1);
  const copy = Object.values(state.copies)[0];
  (copy as unknown as { incoming: unknown }).incoming = incoming;
  expect(() => x.adapter.save('guest', state, () => undefined)).toThrow('Invalid stored copy');
});
it('keeps active copies readable through persistent orphan cleanup failure without losing recovery metadata', async () => {
  const x = fixture();
  await x.adapter.save('guest', snapshot(1), () => undefined);
  await x.adapter.save('user:B', snapshot(3), () => undefined);
  const foreign = [...x.values].filter(([key]) => key.includes('user%3AB'));
  const remove = x.kv.removeItem.getMockImplementation()!;
  x.kv.removeItem.mockRejectedValue(new Error('cleanup unavailable'));
  const committed = snapshot(2);
  await x.adapter.save('guest', committed, () => undefined);
  const pendingKey = [...x.values.keys()].find(key => key.includes(':guest:') && key.endsWith(':pending'))!;
  const pending = x.values.get(pendingKey);
  expect(pending).toBeDefined();
  expect(await x.adapter.load('guest')).toEqual(committed);
  expect(await x.adapter.load('guest')).toEqual(committed);
  await expect(x.adapter.save('guest', snapshot(4), () => undefined)).rejects.toThrow('cleanup unavailable');
  expect(x.values.get(pendingKey)).toBe(pending);
  expect([...x.values].filter(([key]) => key.includes('user%3AB'))).toEqual(foreign);
  x.kv.removeItem.mockImplementation(remove);
  expect(await x.adapter.load('guest')).toEqual(committed);
  expect(x.values.has(pendingKey)).toBe(false);
  await x.adapter.save('guest', snapshot(4), () => undefined);
  expect(await x.adapter.load('guest')).toEqual(snapshot(4));
});

it('erases one destination including pending generations without touching other scopes or Journal', async () => {
  const x = fixture();
  await x.adapter.save('guest', snapshot(200), () => undefined);
  await x.adapter.save('user:B', snapshot(2), () => undefined);
  x.values.set('gemini_dream_journal_dreams', 'Journal remains');
  const foreign = [...x.values].filter(([key]) => !key.startsWith('noctalia_lucid_journal_copies:guest:'));
  const remove = x.kv.removeItem.getMockImplementation()!;
  x.kv.removeItem.mockRejectedValue(new Error('cleanup unavailable'));
  await x.adapter.save('guest', snapshot(1), () => undefined);
  expect([...x.values.keys()].some(key => key.endsWith(':pending'))).toBe(true);
  x.kv.removeItem.mockImplementation(remove);
  await x.adapter.clear('guest');
  expect(await x.adapter.load('guest')).toBeNull();
  expect([...x.values]).toEqual(foreign);
  await x.adapter.clear('guest');
  expect([...x.values]).toEqual(foreign);
});

it.each(['chunk', 'manifest', 'erasing'])('retries interrupted %s removal without losing its deletion inventory', async phase => {
  const x = fixture();
  await x.adapter.save('guest', snapshot(200), () => undefined);
  const remove = x.kv.removeItem.getMockImplementation()!;
  x.kv.removeItem.mockImplementation(async key => {
    if (phase === 'chunk' ? key.includes(':chunk:') : key.endsWith(phase === 'manifest' ? ':v2' : ':erasing')) throw new Error('remove failed');
    await remove(key);
  });
  await expect(x.adapter.clear('guest')).rejects.toThrow('remove failed');
  expect([...x.values.keys()].some(key => key.endsWith(':erasing'))).toBe(true);
  await expect(x.adapter.load('guest')).rejects.toThrow('remove failed');
  x.kv.removeItem.mockImplementation(remove);
  await x.adapter.clear('guest');
  expect(x.values.size).toBe(0);
  expect(await x.adapter.load('guest')).toBeNull();
});

it('does not delete anything when durable erasure intent cannot be written', async () => {
  const x = fixture();
  const state = snapshot(1);
  await x.adapter.save('guest', state, () => undefined);
  x.kv.setItem.mockRejectedValue(new Error('write failed'));
  await expect(x.adapter.clear('guest')).rejects.toThrow('write failed');
  expect(await x.adapter.load('guest')).toEqual(state);
});

function oneCopy(sourceAccount: string, id: string, text: string): JournalImportSnapshot {
  const identity = journalCopyIdentity(sourceAccount, id);
  return { version: 1, checkpoint: { grantId: `grant-${sourceAccount}`, sourceAccount, cursor: null, done: true },
    copies: { [identity]: { identity, sourceProduct: 'journal', sourceAccount, sourceId: id,
      sourceRevision: '00000000-0000-4000-8000-000000000001', createdAt: date, importedAt: date, text, edited: false, deleted: false } } };
}

it('unions distinct guest/account source identities through the one explicit transfer', async () => {
  const x = fixture();
  const guest = oneCopy('G', '1', 'Guest dream');
  const account = oneCopy('A', '0', 'Account dream');
  await x.adapter.save('guest', guest, () => undefined);
  await x.adapter.save('user:B', account, () => undefined);
  await claimLucidJournalImportGuestCopies('user:B', () => undefined, x.kv);
  expect(await x.adapter.load('guest')).toBeNull();
  const merged = await x.adapter.load('user:B');
  expect(merged?.copies[journalCopyIdentity('G', '1')].text).toBe('Guest dream');
  expect(merged?.copies[journalCopyIdentity('A', '0')].text).toBe('Account dream');
  expect(merged?.checkpoint).toEqual(account.checkpoint);
});

it('does not erase guest copies when a destination chunk write fails', async () => {
  const x = fixture();
  const guest = oneCopy('G', '1', 'Guest dream');
  await x.adapter.save('guest', guest, () => undefined);
  const set = x.kv.setItem.getMockImplementation()!;
  x.kv.setItem.mockImplementation(async (key, value) => {
    if (key.includes('user%3AB') && key.includes(':chunk:')) throw new Error('full');
    await set(key, value);
  });
  await expect(claimLucidJournalImportGuestCopies('user:B', () => undefined, x.kv)).rejects.toThrow('full');
  expect(await x.adapter.load('guest')).toEqual(guest);
  expect(await x.adapter.load('user:B')).toBeNull();
});

it('serializes erasure behind an already-issued page write across adapter instances', async () => {
  const x = fixture();
  const set = x.kv.setItem.getMockImplementation()!;
  let release!: () => void;
  let reached!: () => void;
  const waiting = new Promise<void>(resolve => { reached = resolve; });
  const blocked = new Promise<void>(resolve => { release = resolve; });
  x.kv.setItem.mockImplementation(async (key, value) => {
    if (key.endsWith(':v2')) { reached(); await blocked; }
    await set(key, value);
  });
  const saving = x.adapter.save('guest', snapshot(1), () => undefined);
  await waiting;
  const clearing = createLucidJournalImportStorage().clear('guest');
  release();
  await saving;
  await clearing;
  expect(x.values.size).toBe(0);
});

it('claims copies locally with deduplication, provenance and tombstones, but no guest checkpoint', async () => {
  const x = fixture();
  const guest = snapshot(2);
  Object.values(guest.copies)[1].deleted = true;
  Object.values(guest.copies)[1].text = '';
  const destination = snapshot(1);
  destination.checkpoint = null;
  await x.adapter.save('guest', guest, () => undefined);
  await x.adapter.save('user:A', destination, () => undefined);
  await x.adapter.save('user:B', snapshot(3), () => undefined);
  await claimLucidJournalImportGuestCopies('user:A', () => undefined, x.kv);
  expect(await x.adapter.load('guest')).toBeNull();
  expect(await x.adapter.load('user:A')).toEqual({ ...guest, checkpoint: null });
  expect(await x.adapter.load('user:B')).toEqual(snapshot(3));
  await claimLucidJournalImportGuestCopies('user:A', () => undefined, x.kv);
  expect(await x.adapter.load('user:A')).toEqual({ ...guest, checkpoint: null });
  await x.adapter.clear('user:A');
  expect(await x.adapter.load('user:A')).toBeNull();
});

it('refuses differing duplicate copies before altering either scope', async () => {
  const x = fixture();
  const guest = snapshot(1);
  const destination = snapshot(1);
  Object.values(destination.copies)[0].text = 'Edited account copy';
  Object.values(destination.copies)[0].edited = true;
  await x.adapter.save('guest', guest, () => undefined);
  await x.adapter.save('user:A', destination, () => undefined);
  const before = [...x.values];
  await expect(claimLucidJournalImportGuestCopies('user:A', () => undefined, x.kv)).rejects.toThrow('conflict');
  expect([...x.values]).toEqual(before);
});

it('verifies destination persistence after a lost write acknowledgement', async () => {
  const x = fixture();
  const guest = snapshot(1);
  await x.adapter.save('guest', guest, () => undefined);
  const set = x.kv.setItem.getMockImplementation()!;
  x.kv.setItem.mockImplementation(async (key, value) => {
    await set(key, value);
    if (key === 'noctalia_lucid_journal_copies:user%3AA:v2') throw new Error('lost ack');
  });
  await claimLucidJournalImportGuestCopies('user:A', () => undefined, x.kv);
  expect(await x.adapter.load('guest')).toBeNull();
  expect(await x.adapter.load('user:A')).toEqual({ ...guest, checkpoint: null });
});

it('retries guest cleanup failure with the already verified destination intact', async () => {
  const x = fixture();
  const guest = snapshot(1);
  const destination = snapshot(0);
  destination.checkpoint = { grantId: 'destination-grant', sourceAccount: 'B', cursor: 'next', done: false };
  await x.adapter.save('guest', guest, () => undefined);
  await x.adapter.save('user:A', destination, () => undefined);
  const remove = x.kv.removeItem.getMockImplementation()!;
  x.kv.removeItem.mockImplementation(async key => {
    if (key.startsWith('noctalia_lucid_journal_copies:guest:')) throw new Error('cleanup failed');
    await remove(key);
  });
  await expect(claimLucidJournalImportGuestCopies('user:A', () => undefined, x.kv)).rejects.toThrow('cleanup failed');
  expect(await x.adapter.load('user:A')).toEqual({ ...guest, checkpoint: destination.checkpoint });
  x.kv.removeItem.mockImplementation(remove);
  await claimLucidJournalImportGuestCopies('user:A', () => undefined, x.kv);
  expect(await x.adapter.load('guest')).toBeNull();
  expect(await x.adapter.load('user:A')).toEqual({ ...guest, checkpoint: destination.checkpoint });
});

it('retains guest copies on failed destination write and permits retry', async () => {
  const x = fixture();
  const guest = snapshot(1);
  await x.adapter.save('guest', guest, () => undefined);
  const set = x.kv.setItem.getMockImplementation()!;
  x.kv.setItem.mockRejectedValue(new Error('full'));
  await expect(claimLucidJournalImportGuestCopies('user:A', () => undefined, x.kv)).rejects.toThrow('full');
  expect(await x.adapter.load('guest')).toEqual(guest);
  x.kv.setItem.mockImplementation(set);
  await claimLucidJournalImportGuestCopies('user:A', () => undefined, x.kv);
  expect(await x.adapter.load('user:A')).toEqual({ ...guest, checkpoint: null });
});

it('does not clear guest data when the account generation changes after destination persistence', async () => {
  const x = fixture();
  const guest = snapshot(1);
  await x.adapter.save('guest', guest, () => undefined);
  let active = true;
  const set = x.kv.setItem.getMockImplementation()!;
  x.kv.setItem.mockImplementation(async (key, value) => {
    await set(key, value);
    if (key === 'noctalia_lucid_journal_copies:user%3AA:v2') active = false;
  });
  await expect(claimLucidJournalImportGuestCopies('user:A', () => { if (!active) throw new Error('account changed'); }, x.kv)).rejects.toThrow('account changed');
  expect(await x.adapter.load('guest')).toEqual(guest);
  expect(await x.adapter.load('user:B')).toBeNull();
});
