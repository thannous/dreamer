import { indexDreamTargets, matchesDreamTarget, resolveDreamTarget } from '../identity';
import { applyPendingMutations, removeDream, upsertDream } from '../utils';
import type { DreamAnalysis, DreamMutation } from '@/apps/dreamer/core/types';
const first = { id: 100, remoteId: 1, clientRequestId: 'first', title: 'first' } as DreamAnalysis;
const second = { id: 100, remoteId: 2, clientRequestId: 'second', title: 'second' } as DreamAnalysis;
it('resolves strong identities and refuses ambiguous legacy timestamps', () => {
  expect(resolveDreamTarget([first, second], 100)).toBeUndefined();
  expect(resolveDreamTarget([first, second], second)).toBe(second);
  expect(matchesDreamTarget(first, { ...second, clientRequestId: 'first' })).toBe(false);
});
it('upserts and removes only one remote row when timestamps collide', () => {
  expect(upsertDream([first, second], { ...second, title: 'changed' })).toEqual([first, { ...second, title: 'changed' }]);
  expect(removeDream([first, second], second)).toEqual([first]);
  expect(removeDream([first, second], 100)).toEqual([first, second]);
});
it('applies only the selected durable tombstone', () => {
  const deletion = { operation: 'delete', status: 'pending', payload: { dreamId: 100, remoteId: 2, tombstone: second } } as DreamMutation;
  expect(applyPendingMutations([first, second], [deletion])).toEqual([first]);
});

it('replays a backlog without repeatedly scanning the entire journal or mutating the source', () => {
  let reads = 0;
  const rows = Array.from({ length: 1000 }, (_, i) =>
    Object.defineProperty({ ...first, id: 1000 - i, clientRequestId: 'entry-' + i }, 'remoteId', {
      get: () => { reads++; return i + 1; },
    }));
  const queue = rows.slice(-80).map((dream, i) => ({
    operation: 'update', createdAt: i, status: 'pending', payload: { dream: { ...dream, title: 'edited' } },
  } as DreamMutation));
  const result = applyPendingMutations(rows, queue);
  expect(reads).toBeLessThan(12_000);
  expect(rows.every(row => row.title === 'first')).toBe(true);
  expect(result.filter(row => row.title === 'edited')).toHaveLength(80);
});

it('refreshes target positions after an insertion, an acknowledgement and a removal', () => {
  const local = { ...first, remoteId: undefined, id: 101, clientRequestId: 'capture' };
  const receipt = { ...local, remoteId: 7 };
  const edit = (dream: DreamAnalysis) => ({ operation: 'update', status: 'pending', payload: { dream } } as DreamMutation);
  const result = applyPendingMutations([first, second], [
    ...Array.from({ length: 12 }, () => edit(second)),
    edit(local), edit(receipt), edit({ ...receipt, title: 'accepted' }),
    { operation: 'delete', status: 'pending', payload: { dreamId: 100, remoteId: 1 } } as DreamMutation,
    edit({ ...second, title: 'changed' }),
  ]);
  expect(result.map(row => [row.remoteId, row.title])).toEqual([[7, 'accepted'], [2, 'changed']]);
});

it('does not invent strong identity for a raw legacy deletion and removes only a unique target', () => {
  const deletion = { operation: 'delete', status: 'pending', payload: { dreamId: 100 } } as DreamMutation;
  expect(applyPendingMutations([first, second], [deletion])).toEqual([first, second]);
  const local = { ...first, remoteId: undefined, clientRequestId: undefined };
  expect(applyPendingMutations([local], [deletion])).toEqual([]);
  expect(matchesDreamTarget(local, { id: 100, clientRequestId: 'dream-100' })).toBe(true);
  expect(matchesDreamTarget(first, { id: 100, clientRequestId: 'dream-100' })).toBe(false);
  expect(matchesDreamTarget(local, { id: 100, clientRequestId: 'other-stable-client' })).toBe(false);
});

it('indexes first matches across receipts, pending captures, timestamp collisions and legacy aliases', () => {
  const identities = [
    first, second, { ...second, clientRequestId: 'first' }, { ...first, id: 200 },
    { ...first, remoteId: undefined }, { ...second, remoteId: undefined },
    { ...first, remoteId: undefined, clientRequestId: undefined },
    { ...first, remoteId: undefined, clientRequestId: 'dream-100' },
    { ...first, remoteId: undefined, clientRequestId: 'dream-200' },
    { ...first, remoteId: undefined, clientRequestId: 'dream-100', id: 200 },
    { ...first, clientRequestId: undefined, remoteId: 0 },
    { ...first, clientRequestId: 'dream-100' },
  ];
  for (const a of identities) for (const b of identities) {
    const rows = [a, b];
    const lookup = indexDreamTargets(rows);
    expect(identities.map(lookup)).toEqual(identities.map(row =>
      rows.findIndex(candidate => matchesDreamTarget(candidate, row))));
  }
});
