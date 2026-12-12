#!/usr/bin/env node
// Run from the repository root with the pinned Node version, e.g.
// mise exec -- node --expose-gc scripts/perf/measure-journal.mjs 5000 25
// Same harness on each checkout. No credentials, native bridge, network or user files.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync } from 'node:zlib';
import { createClient } from '@supabase/supabase-js';
import { buildSync } from 'esbuild';

const count = Number(process.argv[2] ?? 5000);
const samples = Number(process.argv[3] ?? 25);
assert(Number.isSafeInteger(count) && count >= 50 && count <= 20000);
assert(Number.isSafeInteger(samples) && samples > 0 && samples <= 100);
const bundle = buildSync({
  stdin: { contents: `
    export { createJournalRecordStore } from './apps/dreamer/features/journal/storage/recordStore';
    export { mergeDreamSnapshot } from './apps/dreamer/features/journal/storage/snapshotMerge';
    export { createNarrowingFilter } from './apps/dreamer/features/journal/filters';
    export { getDreamIdentityKey } from './apps/dreamer/core/dream/identity';
    export { applyPendingMutations, upsertDream } from './apps/dreamer/core/dream/utils';
    export { buildDreamTrends } from './apps/dreamer/features/trends/model';
    export { createJournalRepository } from './apps/dreamer/features/journal/remote/repository';
  `, resolveDir: process.cwd() },
  bundle: true, packages: 'external', platform: 'node', format: 'esm', write: false,
});
const app = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const now = Date.UTC(2026, 9, 15, 8);
function entry(n) {
  const title = ['Au bord de l’océan', 'La forêt', 'Sous la pluie', 'Le vol'][Math.abs(n) % 4];
  return {
    id: now - n * 86400000, clientRequestId: 'entry-' + n, title,
    transcript: (title + ' — Je marchais sous les étoiles et je voyais la lune dans la rivière. ').repeat(3) + n,
    shareableQuote: '', imageUrl: '', theme: 'calm', dreamType: 'Lucid Dream',
    ...(n % 3 ? {
      isAnalyzed: true, analysisStatus: 'done', analyzedAt: now - n * 86400000,
      interpretation: 'A new path opens up. '.repeat(24),
      emotions: [{ name: 'Joy', insight: 'Light' }],
      symbols: [{ name: 'Eau', meaning: 'Rivière' }],
    } : {}),
    chatHistory: n % 5 ? [] : [{ role: 'user', text: 'Tell me more' }, { role: 'model', text: 'Look at the sky. '.repeat(10) }],
  };
}
// heapDelta is the V8 heap change at return, not peak memory or device RSS.
// A checkpoint before each write makes WAL lengths comparable across runs.
const results = {};
async function measure(name, task, check, before = () => {}) {
  const rows = [];
  for (let i = -3; i < samples; i++) {
    await before();
    global.gc?.();
    const heap = process.memoryUsage().heapUsed;
    const cpu = process.threadCpuUsage();
    const started = performance.now();
    const result = await task(i + 4);
    const ms = performance.now() - started;
    const { user, system } = process.threadCpuUsage(cpu);
    const heapDelta = process.memoryUsage().heapUsed - heap;
    const counters = check(result);
    if (i >= 0) rows.push({ ms, threadCpuMs: (user + system) / 1000, heapDelta, ...counters });
  }
  results[name] = Object.fromEntries(Object.keys(rows[0]).map(field => {
    const values = rows.map(row => row[field]).sort((a, b) => a - b);
    const percentile = p => Number(values[Math.ceil(values.length * p) - 1].toFixed(3));
    return [field, { median: percentile(.5), p95: percentile(.95) }];
  }));
}

const dreams = Array.from({ length: count }, (_, n) => entry(n));
const remote = dreams.map((dream, i) => ({ ...dream, remoteId: count - i, revisionId: 'v-' + i }));
const directory = mkdtempSync(join(tmpdir(), 'noctalia-journal-'));
const path = join(directory, 'journal.db');
const db = new DatabaseSync(path);
try {
  const adapter = {
    execAsync: async sql => db.exec(sql),
    runAsync: async (sql, ...args) => db.prepare(sql).run(...args),
    getAllAsync: async (sql, ...args) => db.prepare(sql).all(...args),
    withExclusiveTransactionAsync: async task => {
      db.exec('BEGIN IMMEDIATE');
      try { await task(adapter); db.exec('COMMIT'); }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  };
  const makeStore = () => app.createJournalRecordStore({
    database: async () => adapter, keyOf: app.getDreamIdentityKey,
    validate: row => Number.isSafeInteger(row?.id) && typeof row.transcript === 'string',
    encode: async row => JSON.stringify(row),
    orderKey: (_scope, row) => row.id,
  });
  const legacy = async () => null;
  await makeStore().write('cache', remote, legacy);
  const store = makeStore();
  let journal = await store.read('cache', legacy);
  const changed = () => db.prepare('SELECT total_changes() AS n').get().n;
  let previous;
  await measure('capture', async i => {
    journal = app.upsertDream(journal, entry(-i));
    await store.write('cache', journal, legacy);
  }, () => ({
    rowsWritten: changed() - previous, walBytes: statSync(path + '-wal').size,
  }), () => {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    previous = changed();
  });
  await measure('favorite', async () => {
    journal = app.upsertDream(journal, { ...journal[0], isFavorite: !journal[0].isFavorite });
    await store.write('cache', journal, legacy);
  }, () => ({
    rowsWritten: changed() - previous, walBytes: statSync(path + '-wal').size,
  }), () => {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    previous = changed();
  });
  // A fresh app has already put the account cache on screen. Even if every
  // revision matches, the checkpoint is a separate set of SQLite rows.
  await makeStore().write('account', remote, legacy);
  await makeStore().write('checkpoint', remote, legacy);
  let reader;
  await measure('unchangedAfterRestart', async () => {
    const checkpoint = await reader.read('checkpoint', legacy, undefined, 'account');
    await reader.write('account', checkpoint.slice(), legacy);
    return checkpoint;
  }, checkpoint => {
    assert.deepEqual(checkpoint, remote);
    return { rowsWritten: changed() - previous, walBytes: statSync(path + '-wal').size };
  }, async () => {
    reader = makeStore();
    assert.deepEqual(await reader.read('account', legacy), remote);
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    previous = changed();
  });
  const reopened = await makeStore().read('cache', legacy);
  assert.deepEqual(reopened, journal);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
} finally {
  db.close();
  rmSync(directory, { recursive: true, force: true });
}

const local = [entry(-1), ...remote];
const refreshed = remote.slice();
refreshed[0] = { ...remote[0], title: 'server edit' };
await measure('refreshWhileCapturing', () => app.mergeDreamSnapshot(remote, local, refreshed), result => {
  assert.equal(result.length, count + 1);
  assert.equal(result[0].title, 'server edit');
  assert.equal(result.at(-1), local[0]);
});
const pending = remote.slice(-Math.min(50, count)).map((dream, i) => ({
  operation: 'update', createdAt: i, status: 'pending', payload: { dream: { ...dream, isFavorite: true } },
}));
await measure('offlineUpdates', () => app.applyPendingMutations(remote, pending), result => {
  assert.equal(result.length, count);
  assert(result.slice(-pending.length).every(row => row.isFavorite && row.syncState === 'pending'));
});
const filter = app.createNarrowingFilter();
await measure('search', () => {
  let matches;
  for (const searchQuery of ['', 'f', 'fo', 'for', 'fore', 'foret']) {
    matches = filter(dreams, { searchQuery }, { searchOptions: { dreamTypeLabelResolver: () => 'Rêve lucide' } });
  }
  return matches;
}, result => assert.equal(result.length, Math.floor((count + 2) / 4)));
await measure('trends', () => app.buildDreamTrends(dreams, { now, period: 'all' }), result => assert.equal(result.count, count));
await measure('month', () => app.buildDreamTrends(dreams, { now, period: '30' }), result => assert.equal(result.count, 30));

// Exercise the real PostgREST query builder and repository with a deterministic
// local transport. Compare response bodies, without claiming server latency.
const rows = remote.slice(0, 500).map(dream => ({
  id: dream.remoteId, created_at: new Date(dream.id).toISOString(),
  revision_id: createHash('sha256').update(dream.revisionId).digest('hex').slice(0, 36),
  transcript: dream.transcript, title: dream.title, interpretation: dream.interpretation ?? '',
  chat_history: dream.chatHistory, analysis_details: { emotions: dream.emotions, symbols: dream.symbols },
}));
const bodies = [];
const client = createClient('https://journal.invalid', 'fixture', {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: async input => {
    const params = new URL(input).searchParams;
    assert.equal(params.get('user_id'), 'eq.synthetic');
    const ids = params.get('id')?.slice(4, -1).split(',').map(Number);
    const selected = ids ? rows.filter(row => ids.includes(row.id)) : rows;
    const body = JSON.stringify(params.get('select') === '*'
      ? selected : selected.map(({ id, revision_id }) => ({ id, revision_id })));
    bodies.push(body);
    return new Response(body, { headers: { 'Content-Type': 'application/json' } });
  } },
});
const repository = app.createJournalRepository({ getClient: () => ({
  from: client.from.bind(client), auth: { getSession: async () => ({ data: { session: { user: { id: 'synthetic' } } } }) },
}) });
const initial = await repository.fetchDreamFullPage('synthetic');
const transfers = [];
for (const missing of new Set([0, 1, Math.min(110, rows.length), rows.length])) {
  const cachedDreams = new Map(initial.items.slice(missing).map(dream => [dream.remoteId, dream]));
  bodies.length = 0;
  const page = await repository.fetchDreamFullPage('synthetic', { cachedDreams });
  assert.deepEqual(page.items, initial.items);
  transfers.push({ rows: rows.length, missing, requests: bodies.length,
    jsonBytes: bodies.reduce((n, body) => n + Buffer.byteLength(body), 0),
    gzipBytes: bodies.reduce((n, body) => n + gzipSync(body).length, 0) });
}
console.log(JSON.stringify({ node: process.version, count, samples, gc: !!global.gc, results, transfers }, null, 2));
