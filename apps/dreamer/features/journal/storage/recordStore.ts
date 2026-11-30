/** Incremental records with an atomic scope commit; no native imports in the engine. */
export type RecordTransaction = {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: (string | number | null)[]): Promise<unknown>;
  getAllAsync<T>(sql: string, ...params: (string | number | null)[]): Promise<T[]>;
};
export type RecordDatabase = RecordTransaction & {
  withExclusiveTransactionAsync(task: (transaction: RecordTransaction) => Promise<void>): Promise<void>;
};
type Scope = { version: number; revision: number; present: number; record_count: number };
type Row = { identity: string; position: number; value: string };

export function createJournalRecordStore<T extends object>({ database, keyOf, encode, validate, onWriteProgress }: {
  database: () => Promise<RecordDatabase>;
  keyOf: (value: T) => string;
  encode: (value: T) => Promise<string>;
  validate: (value: unknown) => boolean;
  onWriteProgress?: (phase: string, counts: Record<string, number>) => void;
}) {
  let ready: Promise<RecordDatabase> | undefined;
  let tail: Promise<unknown> = Promise.resolve();
  const snapshots = new Map<string, { revision: number; values: T[] }>();
  const remember = (scope: string, revision: number, values: T[]) => {
    snapshots.delete(scope);
    snapshots.set(scope, { revision, values });
    while (snapshots.size > 3) snapshots.delete(snapshots.keys().next().value!);
  };
  const serial = <R>(task: () => Promise<R>): Promise<R> => {
    const run = tail.catch(() => undefined).then(task);
    tail = run;
    return run;
  };
  const open = () => ready ??= database().then(async db => {
    await db.execAsync(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS journal_scopes (
        scope TEXT PRIMARY KEY NOT NULL, version INTEGER NOT NULL,
        revision INTEGER NOT NULL, present INTEGER NOT NULL, record_count INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS journal_records (
        scope TEXT NOT NULL, identity TEXT NOT NULL, position INTEGER NOT NULL,
        value TEXT NOT NULL, PRIMARY KEY(scope, identity));
      CREATE INDEX IF NOT EXISTS journal_records_scope_position
        ON journal_records(scope, position);`);
    return db;
  }).catch(error => { ready = undefined; throw error; });
  const check = (values: T[]) => {
    const keys = new Set<string>();
    for (const value of values) {
      if (!validate(value)) throw new Error('Invalid journal record');
      const key = keyOf(value);
      if (!key || keys.has(key)) throw new Error('Duplicate or invalid journal identity');
      keys.add(key);
    }
  };
  // Bound SQLite parameters and amortize native bridge calls for large reorder/migration batches.
  const batchSize = 100;
  const insertRows = async (tx: RecordTransaction, scope: string, rows: { identity: string; position: number; value: string }[]) => {
    for (let start = 0; start < rows.length; start += batchSize) {
      const batch = rows.slice(start, start + batchSize);
      await tx.runAsync(`INSERT INTO journal_records(scope, identity, position, value) VALUES ${batch.map(() => '(?, ?, ?, ?)').join(',')}
        ON CONFLICT(scope, identity) DO UPDATE SET position=excluded.position, value=excluded.value`,
      ...batch.flatMap(row => [scope, row.identity, row.position, row.value]));
    }
  };
  const getScope = async (tx: RecordTransaction, scope: string) => {
    const [info] = await tx.getAllAsync<Scope>('SELECT version, revision, present, record_count FROM journal_scopes WHERE scope=?', scope);
    if (info && (info.version !== 1 || !Number.isSafeInteger(info.revision) || ![0, 1].includes(info.present))) {
      throw new Error('Unsupported journal record schema');
    }
    return info;
  };
  const ensureScope = async (tx: RecordTransaction, scope: string, legacy: () => Promise<T[] | null>) => {
    const existing = await getScope(tx, scope);
    if (existing) return existing;
    const values = await legacy(); // Read errors abort migration; never interpret them as empty.
    if (values !== null && !Array.isArray(values)) throw new Error('Invalid legacy journal');
    check(values ?? []);
    const rows = [];
    for (const [position, value] of (values ?? []).entries()) {
      rows.push({ identity: keyOf(value), position, value: await encode(value) });
      if (rows.length === batchSize) { await insertRows(tx, scope, rows); rows.length = 0; }
    }
    await insertRows(tx, scope, rows);
    const info = { version: 1, revision: 0, present: values === null ? 0 : 1, record_count: values?.length ?? 0 };
    await tx.runAsync('INSERT INTO journal_scopes(scope, version, revision, present, record_count) VALUES (?, 1, 0, ?, ?)', scope, info.present, info.record_count);
    return info;
  };
  return {
    read: (scope: string, legacy: () => Promise<T[] | null>, firstPage?: {
      size: number; publish: (values: T[]) => void;
    }): Promise<T[] | null> => serial(async () => {
      const db = await open();
      let result: T[] | null = null;
      let revision = 0;
      await db.withExclusiveTransactionAsync(async tx => {
        const info = await ensureScope(tx, scope, legacy);
        revision = info.revision;
        if (!info.present) return;
        const cached = snapshots.get(scope);
        if (cached?.revision === info.revision && cached.values.length === info.record_count) {
          result = cached.values;
          return;
        }
        const decode = (row: Row) => {
          const value = JSON.parse(row.value) as T;
          if (!validate(value) || keyOf(value) !== row.identity) throw new Error('Corrupt journal record');
          return value;
        };
        if (firstPage && info.record_count > firstPage.size) {
          // Only the guest journal requests a preview. The scoped index also supports
          // existing journals whose physical positions differ from timestamp order.
          const scopeLiteral = "'" + scope.replaceAll("'", "''") + "'";
          const order = "CASE WHEN json_valid(value) THEN json_extract(value, '$.id') END DESC, position";
          await tx.execAsync(`CREATE INDEX IF NOT EXISTS journal_records_guest_newest
            ON journal_records(scope, ${order}) WHERE scope=${scopeLiteral}`);
          const page = await tx.getAllAsync<Row>(`SELECT identity, position, value FROM journal_records
            WHERE scope=? ORDER BY ${order} LIMIT ?`, scope, firstPage.size);
          const decoded = new Map(page.map(row => [row.identity, decode(row)]));
          firstPage.publish([...decoded.values()]);
          // Keep each native transfer and JS decode bounded while the list renders.
          // Use the same SQLite snapshot even if another connection changes the journal.
          const values: T[] = [];
          let position = -1;
          while (values.length < info.record_count) {
            const batch = await tx.getAllAsync<Row>(`SELECT identity, position, value FROM journal_records
              WHERE scope=? AND position>? ORDER BY position LIMIT ?`, scope, position, batchSize);
            if (!batch.length) throw new Error('Incomplete journal records');
            for (const row of batch) {
              if (row.position !== values.length) throw new Error('Invalid journal positions');
              values.push(decoded.get(row.identity) ?? decode(row));
              position = row.position;
            }
          }
          const [count] = await tx.getAllAsync<{ total: number }>(
            'SELECT COUNT(*) AS total FROM journal_records WHERE scope=?', scope);
          if (count.total !== info.record_count) throw new Error('Incomplete journal records');
          result = values;
          return;
        }
        const rows = await tx.getAllAsync<Row>('SELECT identity, position, value FROM journal_records WHERE scope=? ORDER BY position', scope);
        if (rows.length !== info.record_count) throw new Error('Incomplete journal records');
        result = rows.map(decode);
        check(result);
      });
      if (result !== null) remember(scope, revision, result);
      return result;
    }),
    write: (scope: string, values: T[], legacy: () => Promise<T[] | null>): Promise<void> => serial(async () => {
      const progress = (phase: string, counts: Record<string, number> = {}) => {
        try { onWriteProgress?.(phase, counts); } catch { /* Observability cannot affect durability. */ }
      };
      progress('queued');
      check(values);
      const db = await open();
      progress('opened');
      let revision = 0;
      await db.withExclusiveTransactionAsync(async tx => {
        const info = await ensureScope(tx, scope, legacy);
        progress('transaction');
        const snapshot = snapshots.get(scope);
        let changedCount = 0;
        let movedCount = 0;
        const previous = new Map(snapshot?.revision === info.revision
          ? snapshot.values.map((value, position) => [keyOf(value), { value, position }] as const) : []);
        const remaining = snapshot?.revision === info.revision
          ? new Set(previous.keys())
          : new Set((await tx.getAllAsync<{ identity: string }>('SELECT identity FROM journal_records WHERE scope=?', scope)).map(row => row.identity));
        const changed: { identity: string; position: number; value: string }[] = [];
        const moved: { identity: string; position: number }[] = [];
        const flushMoves = async () => {
          if (!moved.length) return;
          await tx.runAsync(`UPDATE journal_records SET position=CASE identity ${moved.map(() => 'WHEN ? THEN ?').join(' ')} END
            WHERE scope=? AND identity IN (${moved.map(() => '?').join(',')})`,
          ...moved.flatMap(row => [row.identity, row.position]), scope, ...moved.map(row => row.identity));
          moved.length = 0;
        };
        for (const [position, value] of values.entries()) {
          const identity = keyOf(value);
          remaining.delete(identity);
          const old = previous.get(identity);
          if (old?.value === value) {
            if (old.position !== position) {
              movedCount++;
              moved.push({ identity, position });
              if (moved.length === batchSize) await flushMoves();
            }
          } else {
            changedCount++;
            changed.push({ identity, position, value: await encode(value) });
            if (changedCount === 1) progress('first_encoded');
            if (changed.length === batchSize) { await insertRows(tx, scope, changed); changed.length = 0; }
          }
        }
        progress('prepared');
        await insertRows(tx, scope, changed);
        await flushMoves();
        const removed = [...remaining];
        for (let start = 0; start < removed.length; start += batchSize) {
          const batch = removed.slice(start, start + batchSize);
          await tx.runAsync(`DELETE FROM journal_records WHERE scope=? AND identity IN (${batch.map(() => '?').join(',')})`, scope, ...batch);
        }
        progress('records', { changed: changedCount, moved: movedCount, removed: removed.length, cached: snapshot?.revision === info.revision ? 1 : 0 });
        revision = info.revision + 1;
        await tx.runAsync('UPDATE journal_scopes SET revision=?, present=1, record_count=? WHERE scope=?', revision, values.length, scope);
      });
      progress('committed');
      // Publish only after COMMIT. Failed writes cannot poison the reference cache.
      remember(scope, revision, values);
    }),
    clear: (scope: string): Promise<void> => serial(async () => {
      const db = await open();
      await db.withExclusiveTransactionAsync(async tx => {
        await tx.runAsync('DELETE FROM journal_records WHERE scope=?', scope);
        await tx.runAsync(`INSERT INTO journal_scopes(scope, version, revision, present, record_count) VALUES (?, 1, 0, 1, 0)
          ON CONFLICT(scope) DO UPDATE SET revision=revision+1, present=1, record_count=0`, scope);
      });
      snapshots.delete(scope);
    }),
  };
}
