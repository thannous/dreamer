'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');
const Module = require('node:module');
function loadStore() {
  const file = path.join(__dirname, '../apps/dreamer/features/journal/storage/recordStore.ts');
  const mod = new Module(file, module);
  mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file);
  return mod.exports.createJournalRecordStore;
}
describe('journal records on real SQLite', () => {
  let dir, db, store, fail, encode;
  function open(orderKey) {
    db = new DatabaseSync(path.join(dir, 'journal.db'));
    const adapter = {
      execAsync: async sql => db.exec(sql),
      getAllAsync: async (sql, ...args) => db.prepare(sql).all(...args),
      runAsync: async (sql, ...args) => {
        if (fail && sql.startsWith('INSERT INTO journal_records')) throw new Error('injected disk failure');
        return db.prepare(sql).run(...args);
      },
      withExclusiveTransactionAsync: async task => {
        db.exec('BEGIN IMMEDIATE');
        try { await task(adapter); db.exec('COMMIT'); }
        catch (error) { db.exec('ROLLBACK'); throw error; }
      },
    };
    encode = jest.fn(async value => JSON.stringify(value));
    store = loadStore()({ database: async () => adapter, keyOf: row => row.key, encode, orderKey,
      validate: row => typeof row?.key === 'string' });
  }
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dreamer-records-')); fail = false; open(); });
  afterEach(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const legacy = async () => [{ key: 'a', text: 'original' }, { key: 'b', text: 'retained' }];
  const newest = (_scope, row) => row.id;
  const changes = () => db.prepare('SELECT total_changes() AS n').get().n;
  it('adds a dream to an existing newest-first journal without rewriting older rows', async () => {
    const seed = Array.from({ length: 1000 }, (_, i) => ({ key: String(i), id: 1000 - i }));
    await store.write('A', seed, legacy);
    db.close(); open(newest);
    let rows = await store.read('A', legacy);
    for (const id of [1001, 1002, 1003]) {
      const before = changes();
      rows = [{ key: 'new-' + id, id }, ...rows];
      await store.write('A', rows, legacy);
      expect(changes() - before).toBe(2); // one record and the atomic scope revision
      expect(await store.read('A', legacy)).toEqual(rows);
    }
    db.close(); open(newest);
    const publish = jest.fn();
    const reopened = await store.read('A', legacy, { size: 40, publish });
    expect(publish.mock.calls[0][0]).toEqual(rows.slice(0, 40));
    expect(reopened).toEqual(rows);
    const favorite = [...reopened];
    favorite[1] = { ...favorite[1], isFavorite: true };
    const before = changes();
    await store.write('A', favorite, legacy);
    expect(changes() - before).toBe(2);
    db.close(); open(newest);
    expect(await store.read('A', legacy)).toEqual(favorite);
  });
  it('preserves tied timestamps, replacements, deletions and failed writes after appends', async () => {
    db.close(); open(newest);
    const original = [{ key: 'b', id: 2 }, { key: 'a', id: 1 }];
    await store.write('A', original, legacy);
    const rows = [{ key: 'c', id: 3 }, ...original];
    await store.write('A', rows, legacy);
    await expect(store.write('A', [{ key: 'a', id: 5 }, ...rows], legacy)).rejects.toThrow();
    fail = true;
    await expect(store.write('A', [{ key: 'd', id: 6 }, ...rows], legacy)).rejects.toThrow();
    fail = false;
    expect(await store.read('A', legacy)).toEqual(rows);
    const tied = [{ key: 'd', id: 3 }, ...rows];
    await store.write('A', tied, legacy);
    db.close(); open(newest);
    expect(await store.read('A', legacy)).toEqual(tied);
    const edited = [tied[1], tied[0], { key: 'replacement', id: 2 }];
    await store.write('A', edited, legacy);
    db.close(); open(newest);
    expect(await store.read('A', legacy)).toEqual(edited);
    expect(Object.values(db.prepare('PRAGMA integrity_check').get())).toEqual(['ok']);
  });
  it('keeps dense slots on receipt replacement and deletion, and skips unchanged checkpoint writes', async () => {
    db.close(); open(newest);
    const original = Array.from({ length: 250 }, (_, i) => ({ key: String(i), id: 250 - i }));
    await store.write('A', original, legacy);
    await store.write('A', [{ key: 'local', id: 300 }, ...original], legacy);
    const ack = [{ key: 'server', id: 300 }, ...original];
    let before = changes();
    await store.write('A', ack, legacy);
    expect(changes() - before).toBe(3);
    before = changes();
    await store.write('A', [...ack], legacy);
    expect(changes() - before).toBe(0);
    const retained = ack.filter((_, i) => i !== 4);
    await store.write('A', retained, legacy);
    expect(changes() - before).toBeLessThanOrEqual(3);
    db.close(); open(newest);
    expect(await store.read('A', legacy)).toEqual(retained);
    expect(db.prepare('SELECT position FROM journal_records ORDER BY position').all().map(row => row.position))
      .toEqual(retained.map((_, i) => i));
  });
  it('reuses only identical account rows for a cold checkpoint read, including shifted and sparse slots', async () => {
    db.close(); open(newest);
    const server = Array.from({ length: 500 }, (_, i) => ({ key: String(i), id: 500 - i, text: 'server' }));
    const cache = server.map((row, i) => i % 4 ? row : { ...row, original: 'device only' });
    // The UI and checkpoint have independently assigned physical positions.
    await store.write('account', cache.slice(1).reverse(), legacy);
    await store.write('server', server, legacy);
    db.close(); open(newest);
    const account = await store.read('account', legacy);
    const checkpoint = await store.read('server', legacy, undefined, 'account');
    expect(checkpoint).toEqual(server);
    expect(checkpoint[1]).toBe(account[0]);
    expect(checkpoint[4]).not.toBe(account[3]);
    const before = changes();
    await store.write('account', checkpoint, legacy);
    expect(changes() - before).toBe(126); // 124 changed rows, one new row, scope revision
    db.close(); open(newest);
    await store.read('account', legacy);
    const unchanged = await store.read('server', legacy, undefined, 'account');
    const refreshed = changes();
    await store.write('account', unchanged.slice(), legacy);
    expect(changes() - refreshed).toBe(0);
    expect(encode).not.toHaveBeenCalled();
  });
  it('ignores a stale account snapshot and still checks checkpoint positions', async () => {
    await store.write('account', [{ key: 'a', text: 'unsynced' }], legacy);
    await store.write('server', await legacy(), legacy);
    db.close(); open(newest);
    await store.read('account', legacy);
    db.exec(`UPDATE journal_records SET value=(SELECT value FROM journal_records WHERE scope='server' AND identity='a')
      WHERE scope='account'; UPDATE journal_scopes SET revision=revision+1 WHERE scope='account'`);
    expect(await store.read('server', legacy, undefined, 'account')).toEqual(await legacy());
    db.close(); open(newest);
    await store.read('account', legacy);
    db.exec("UPDATE journal_records SET position=4 WHERE scope='server' AND identity='a'");
    await expect(store.read('server', legacy, undefined, 'account')).rejects.toThrow('Invalid journal positions');
  });
  it('does not apply an append plan against an externally replaced revision', async () => {
    db.close(); open(newest);
    const original = [{ key: 'b', id: 2 }, { key: 'a', id: 1 }];
    await store.write('A', original, legacy);
    db.exec("DELETE FROM journal_records WHERE scope='A'; UPDATE journal_scopes SET record_count=0, revision=revision+1 WHERE scope='A'");
    const next = [{ key: 'c', id: 3 }, ...original];
    await store.write('A', next, legacy);
    db.close(); open(newest);
    expect(await store.read('A', legacy)).toEqual(next);
  });
  it('rolls back interrupted migration and retries without consuming legacy data', async () => {
    fail = true;
    await expect(store.read('A', legacy)).rejects.toThrow('disk failure');
    fail = false; db.close(); open();
    expect(await store.read('A', legacy)).toEqual(await legacy());
    await store.write('A', [], legacy);
    db.close(); open();
    expect(await store.read('A', legacy)).toEqual([]);
  });
  it('acknowledges only committed changes, preserves other accounts and serializes only changed entities', async () => {
    const rows = await store.read('A', legacy);
    await store.read('B', legacy);
    encode.mockClear();
    const changed = [{ ...rows[0], text: 'new' }, rows[1]];
    await store.write('A', changed, legacy);
    expect(encode).toHaveBeenCalledTimes(1);
    fail = true;
    await expect(store.write('A', [{ key: 'c', text: 'uncommitted' }], legacy)).rejects.toThrow();
    fail = false; db.close(); open();
    expect(await store.read('A', legacy)).toEqual(changed);
    expect(await store.read('B', legacy)).toEqual(await legacy());
    await store.write('A', [changed[0]], legacy);
    expect(await store.read('A', legacy)).toEqual([changed[0]]);
  });
  it('keeps references across unchanged reads and invalidates on another committed revision', async () => {
    const first = await store.read('A', legacy);
    const second = await store.read('A', legacy);
    expect(second[0]).toBe(first[0]);
    encode.mockClear();
    await store.write('A', [{ ...first[0], text: 'edited' }, first[1]], legacy);
    expect(encode).toHaveBeenCalledTimes(1);
    db.prepare('UPDATE journal_records SET value=? WHERE scope=? AND identity=?')
      .run(JSON.stringify({ key: 'b', text: 'external' }), 'A', 'b');
    db.prepare('UPDATE journal_scopes SET revision=revision+1 WHERE scope=?').run('A');
    const refreshed = await store.read('A', legacy);
    expect(refreshed[1]).toEqual({ key: 'b', text: 'external' });
    expect(refreshed[1]).not.toBe(first[1]);
  });
  // UI persistence assertions cannot detect a temporary SQLite sort. Exercise
  // an existing database so adding the read index also proves in-place upgrade.
  it('reads an existing journal in stored order without a temporary sort', async () => {
    const rows = [{ key: 'z', text: 'first' }, { key: 'a', text: 'second' }, { key: 'm', text: 'third' }];
    await store.read('A', async () => rows);
    await store.read('B', legacy);
    db.exec('DROP INDEX IF EXISTS journal_records_scope_position');
    db.close(); open();

    expect(await store.read('A', legacy)).toEqual(rows);
    expect(await store.read('B', legacy)).toEqual(await legacy());
    const plan = db.prepare('EXPLAIN QUERY PLAN SELECT identity, position, value FROM journal_records WHERE scope=? ORDER BY position').all('A');
    expect(plan.some(row => /TEMP B-TREE/i.test(row.detail))).toBe(false);
    expect(Object.values(db.prepare('PRAGMA integrity_check').get())).toEqual(['ok']);
  });
  it('publishes only the newest page before hydrating an unordered guest journal, keeping write order intact', async () => {
    const rows = Array.from({ length: 125 }, (_, id) => ({ key: String(id), id }));
    await store.write('guest', rows, async () => null);
    await store.write('account', [{ id: 900, key: 'private' }], async () => null);
    db.close(); open();
    const publish = jest.fn();
    const read = await store.read('guest', async () => null, { size: 40, publish });
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish.mock.calls[0][0]).toEqual(rows.slice(-40).reverse());
    expect(read).toEqual(rows);
    expect((await store.read('guest', legacy, { size: 40, publish }))[0]).toBe(read[0]);
    expect(publish).toHaveBeenCalledTimes(1);
    const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT identity, position, value FROM journal_records WHERE scope=?
      ORDER BY CASE WHEN json_valid(value) THEN json_extract(value, '$.id') END DESC, position LIMIT ?`).all('guest', 40);
    expect(plan.some(row => row.detail.includes('journal_records_guest_newest'))).toBe(true);
    expect(plan.some(row => /TEMP B-TREE/i.test(row.detail))).toBe(false);
    // Corruption beyond the visible page still fails the complete read.
    db.prepare("UPDATE journal_records SET value='broken' WHERE scope='guest' AND identity='0'").run();
    db.close(); open();
    await expect(store.read('guest', legacy, { size: 40, publish })).rejects.toThrow();
  });
  it('rejects corrupt rows and duplicate identities instead of falling back or truncating', async () => {
    await expect(store.write('A', [{ key: 'a' }, { key: 'a' }], legacy)).rejects.toThrow();
    await store.read('A', legacy);
    db.prepare('UPDATE journal_records SET value=? WHERE scope=?').run('broken json', 'A');
    db.close(); open();
    await expect(store.read('A', legacy)).rejects.toThrow();
  });
  it('keeps absence distinct from an explicitly empty journal and clears without resurrecting legacy', async () => {
    expect(await store.read('guest', async () => null)).toBeNull();
    await store.write('guest', [], async () => null);
    expect(await store.read('guest', async () => null)).toEqual([]);
    await store.clear('A');
    expect(await store.read('A', legacy)).toEqual([]);
  });
});
