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
type Snapshot<T> = { revision: number; values: T[]; positions?: Uint32Array; decoded?: boolean };

export function createJournalRecordStore<T extends object>({ database, keyOf, encode, validate, orderKey, onWriteProgress }: {
  database: () => Promise<RecordDatabase>;
  keyOf: (value: T) => string;
  encode: (value: T) => Promise<string>;
  validate: (value: unknown) => boolean;
  /** Newest first. Physical slots stay dense and break ties, including in v1 databases. */
  orderKey?: (scope: string, value: T) => number;
  onWriteProgress?: (phase: string, counts: Record<string, number>) => void;
}) {
  let ready: Promise<RecordDatabase> | undefined;
  let tail: Promise<unknown> = Promise.resolve();
  const snapshots = new Map<string, Snapshot<T>>();
  const fromDisk = (scope: string, revision: number, rows: T[]): Snapshot<T> => {
    if (!orderKey || rows.every((row, i) => !i || orderKey(scope, rows[i - 1]) >= orderKey(scope, row))) {
      return { revision, values: rows };
    }
    const positions = new Uint32Array(rows.length);
    for (let i = 0; i < rows.length; i++) positions[i] = i;
    positions.sort((a, b) => orderKey(scope, rows[b]) - orderKey(scope, rows[a]) || a - b);
    return { revision, values: Array.from(positions, i => rows[i]), positions };
  };
  const remember = (scope: string, snapshot: Snapshot<T>) => {
    snapshots.delete(scope);
    snapshots.set(scope, snapshot);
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
  const insertRows = async (tx: RecordTransaction, scope: string, rows: Row[], insertOnly = false) => {
    for (let start = 0; start < rows.length; start += batchSize) {
      const batch = rows.slice(start, start + batchSize);
      await tx.runAsync(`INSERT INTO journal_records(scope, identity, position, value) VALUES ${batch.map(() => '(?, ?, ?, ?)').join(',')}
        ${insertOnly ? '' : 'ON CONFLICT(scope, identity) DO UPDATE SET position=excluded.position, value=excluded.value'}`,
      ...batch.flatMap(row => [scope, row.identity, row.position, row.value]));
    }
  };
  // Captures prepend and edits replace immutable objects. Compare references before
  // building any identity maps. Append new records at the end of the physical file
  // so an insert at the top of the journal doesn't rewrite every previous page.
  const planPatch = (scope: string, previous: Snapshot<T>, values: T[]) => {
    const added = values.length - previous.values.length;
    if (added < 0 || added > batchSize || (added && !orderKey)) return null;
    if (orderKey) {
      for (let i = 0; i < added && i + 1 < values.length; i++) {
        if (orderKey(scope, values[i]) <= orderKey(scope, values[i + 1])) return null;
      }
    }
    const edits: number[] = [];
    for (let i = added; i < values.length; i++) {
      const before = previous.values[i - added];
      if (before === values[i]) continue;
      if (edits.length >= batchSize || keyOf(before) !== keyOf(values[i]) ||
        orderKey?.(scope, before) !== orderKey?.(scope, values[i])) return null;
      edits.push(i);
    }
    let positions = previous.positions;
    if (added) {
      positions = new Uint32Array(values.length);
      for (let i = 0; i < added; i++) positions[i] = previous.values.length + i;
      if (previous.positions) positions.set(previous.positions, added);
      else for (let i = added; i < values.length; i++) positions[i] = i - added;
    }
    return { added, edits, positions };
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
  // For a delete, backdated insert or new server identity, fill the holes
  // with new rows and any survivors from the truncated tail. Equal timestamps
  // need the input order as a tie-breaker, so fall back to the original layout.
  const placeRows = (scope: string, values: T[], previous: Map<string, { position: number; value: T }>) => {
    if (!orderKey || !previous.size ||
      !values.every((row, i) => !i || orderKey(scope, values[i - 1]) > orderKey(scope, row))) return values;
    const rows = new Array<T>(values.length);
    const unplaced: T[] = [];
    for (const value of values) {
      const slot = previous.get(keyOf(value))?.position;
      if (slot !== undefined && slot < rows.length) rows[slot] = value;
      else unplaced.push(value);
    }
    for (let i = 0; i < rows.length; i++) {
      if (!rows[i]) rows[i] = unplaced.pop()!;
    }
    return rows;
  };

  const reconcileRows = async (
    tx: RecordTransaction, scope: string, revision: number, values: T[], snapshot: Snapshot<T> | undefined,
    progress: (phase: string, counts?: Record<string, number>) => void,
  ) => {
    check(values);
    let changedCount = 0;
    let movedCount = 0;
    const previous = new Map(snapshot
      ? snapshot.values.map((value, i) => [keyOf(value), { value, position: snapshot.positions?.[i] ?? i }] as const) : []);
    const physical = placeRows(scope, values, previous);
    const remaining = snapshot
      ? previous
      : new Set((await tx.getAllAsync<{ identity: string }>('SELECT identity FROM journal_records WHERE scope=?', scope)).map(row => row.identity));
    const changed: Row[] = [];
    const moved: { identity: string; position: number }[] = [];
    const flushMoves = async () => {
      if (!moved.length) return;
      await tx.runAsync(`UPDATE journal_records SET position=CASE identity ${moved.map(() => 'WHEN ? THEN ?').join(' ')} END
        WHERE scope=? AND identity IN (${moved.map(() => '?').join(',')})`,
      ...moved.flatMap(row => [row.identity, row.position]), scope, ...moved.map(row => row.identity));
      moved.length = 0;
    };
    for (const [position, value] of physical.entries()) {
      const identity = keyOf(value);
      const old = previous.get(identity);
      remaining.delete(identity);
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
    const removed = [...remaining.keys()];
    for (let start = 0; start < removed.length; start += batchSize) {
      const batch = removed.slice(start, start + batchSize);
      await tx.runAsync(`DELETE FROM journal_records WHERE scope=? AND identity IN (${batch.map(() => '?').join(',')})`, scope, ...batch);
    }
    progress('records', { changed: changedCount, moved: movedCount, removed: removed.length, cached: snapshot ? 1 : 0 });
    return fromDisk(scope, revision, physical);
  };

  // A fresh start reads an account twice, first for the UI, then for revision
  // checks. Compare the entire JSON in SQLite. An identity or revision alone
  // would let local edits or device-only transcripts leak into the checkpoint.
  const readSharedRows = async (
    tx: RecordTransaction, scope: string, reuseScope: string, decode: (row: Row) => T,
  ): Promise<T[] | undefined> => {
    const source = snapshots.get(reuseScope);
    if (!source?.decoded || !source.values.length) return;
    const current = await getScope(tx, reuseScope);
    if (current?.revision !== source.revision || current.record_count !== source.values.length) return;

    // Send compact slot numbers over the native bridge. A null slot means
    // this row needs its own decode. Keep the existing dense-position check.
    const [index] = await tx.getAllAsync<{ positions: string; slots: string }>(
      `SELECT json_group_array(position) AS positions, json_group_array(slot) AS slots FROM (
         SELECT r.position, c.position AS slot
         FROM journal_records r LEFT JOIN journal_records c
         ON c.scope=? AND c.identity=r.identity AND c.value=r.value
         WHERE r.scope=? ORDER BY r.position)`, reuseScope, scope);
    const positions: number[] = JSON.parse(index.positions);
    const slots: (number | null)[] = JSON.parse(index.slots);
    let known = source.values;
    if (source.positions) {
      known = new Array<T>(source.values.length);
      for (let i = 0; i < known.length; i++) known[source.positions[i]] = source.values[i];
    }
    const rows = new Array<T>(slots.length);
    const missing: number[] = [];
    for (let i = 0; i < slots.length; i++) {
      if (positions[i] !== i) throw new Error('Invalid journal positions');
      const slot = slots[i];
      if (slot === null) missing.push(i);
      else rows[i] = known[slot];
    }
    for (let i = 0; i < missing.length; i += batchSize) {
      const batch = missing.slice(i, i + batchSize);
      const fresh = await tx.getAllAsync<Row>(
        `SELECT identity, position, value FROM journal_records WHERE scope=? AND position IN (${batch.map(() => '?').join(',')})`, scope, ...batch);
      if (fresh.length !== batch.length) throw new Error('Incomplete journal records');
      for (const row of fresh) rows[row.position] = decode(row);
    }
    return rows;
  };

  return {
    read: (scope: string, legacy: () => Promise<T[] | null>, firstPage?: {
      size: number; publish: (values: T[]) => void;
    }, reuseScope?: string): Promise<T[] | null> => serial(async () => {
      const db = await open();
      let snapshot: Snapshot<T> | undefined;
      await db.withExclusiveTransactionAsync(async tx => {
        const info = await ensureScope(tx, scope, legacy);
        if (!info.present) return;
        const cached = snapshots.get(scope);
        if (cached?.revision === info.revision && cached.values.length === info.record_count) {
          snapshot = cached;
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
          snapshot = fromDisk(scope, info.revision, values);
          return;
        }
        let values = reuseScope ? await readSharedRows(tx, scope, reuseScope, decode) : undefined;
        if (!values) {
          const rows = await tx.getAllAsync<Row>('SELECT identity, position, value FROM journal_records WHERE scope=? ORDER BY position', scope);
          values = rows.map((row, i) => {
            if (row.position !== i) throw new Error('Invalid journal positions');
            return decode(row);
          });
        }
        if (values.length !== info.record_count) throw new Error('Incomplete journal records');
        check(values);
        snapshot = fromDisk(scope, info.revision, values);
        snapshot.decoded = true;
      });
      if (snapshot) remember(scope, snapshot);
      return snapshot?.values ?? null;
    }),
    write: (scope: string, values: T[], legacy: () => Promise<T[] | null>): Promise<void> => serial(async () => {
      const progress = (phase: string, counts: Record<string, number> = {}) => {
        try { onWriteProgress?.(phase, counts); } catch { /* Observability cannot affect durability. */ }
      };
      progress('queued');
      const db = await open();
      progress('opened');
      let committed: Snapshot<T>;
      await db.withExclusiveTransactionAsync(async tx => {
        const info = await ensureScope(tx, scope, legacy);
        progress('transaction');
        const cached = snapshots.get(scope);
        const snapshot = cached?.revision === info.revision && cached.values.length === info.record_count ? cached : undefined;
        const revision = info.revision + 1;
        const patch = snapshot && planPatch(scope, snapshot, values);
        if (patch) {
          const { added, edits, positions } = patch;
          if (!added && !edits.length && snapshot) {
            progress('records', { changed: 0, moved: 0, removed: 0, cached: 1 });
            committed = snapshot;
            return;
          }
          const encodeAt = async (index: number): Promise<Row> => {
            const value = values[index];
            if (!validate(value)) throw new Error('Invalid journal record');
            const identity = keyOf(value);
            if (!identity) throw new Error('Invalid journal identity');
            return { identity, position: positions?.[index] ?? index, value: await encode(value) };
          };
          const inserts = await Promise.all(Array.from({ length: added }, (_, i) => encodeAt(i)));
          const updates = await Promise.all(edits.map(encodeAt));
          if (inserts.length || updates.length) progress('first_encoded');
          progress('prepared');
          // A duplicate prefix key must abort the whole transaction, even if it
          // collides with an unchanged row that never crossed the JS bridge.
          await insertRows(tx, scope, inserts, true);
          await insertRows(tx, scope, updates);
          progress('records', { changed: added + edits.length, moved: 0, removed: 0, cached: 1 });
          committed = { revision, values, positions };
        } else {
          committed = await reconcileRows(tx, scope, revision, values, snapshot, progress);
        }
        await tx.runAsync('UPDATE journal_scopes SET revision=?, present=1, record_count=? WHERE scope=?', revision, values.length, scope);
      });
      progress('committed');
      // Publish only after COMMIT. Failed writes cannot poison the reference cache.
      remember(scope, committed!);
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
