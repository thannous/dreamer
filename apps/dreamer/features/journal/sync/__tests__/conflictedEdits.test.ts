import type { SupabaseClient } from '@supabase/supabase-js';
import type { ChatMessage, DreamAnalysis, DreamMutation } from '@/apps/dreamer/core/types';
import { createJournalMutationTransport } from '@/apps/dreamer/features/journal/remote/mutationTransport';
import { createJournalSyncEngine, type JournalSyncOptions } from '../engine';
import { parsePendingDreamMutationsPayload } from '../mutationPayload';
import { valuesBeforeEdit } from '../queueTransitions';

const question: ChatMessage = { id: 'question', role: 'user', text: 'Why the tide?' };
const answer: ChatMessage = { id: 'answer', role: 'model', text: 'Because it returns.' };
// The phone's copy, saved before the conversation moved the server row on.
const known: DreamAnalysis = { id: 1, remoteId: 42, revisionId: 'r1', clientRequestId: 'dream-a', transcript: 'The tide',
  title: 'Tide', interpretation: '', shareableQuote: '', imageUrl: '', chatHistory: [], dreamType: 'Symbolic Dream',
  isFavorite: false, syncState: 'clean' };

type Row = Record<string, unknown> & { revision_id: string };
type WireMutation = { mutation_id: string; client_request_id: string; operation: string; base_revision: string | null; payload: Record<string, unknown> };

/** One edit of `base` as the journal queues it. */
function editOf(base: DreamAnalysis, change: Partial<DreamAnalysis>, index: number): DreamMutation {
  const dream: DreamAnalysis = { ...base, ...change, syncState: 'pending' };
  return { version: 1, id: `edit-${index}`, userScope: 'user:a', entityType: 'dream', entityKey: 'remote:42',
    operation: 'update', clientRequestId: `receipt-${index}`, baseRevision: base.revisionId, clientUpdatedAt: index,
    createdAt: index, status: 'pending', retryCount: 0, payload: { dream }, before: valuesBeforeEdit(base, dream) };
}

/** Several of them, each on the phone's copy as the previous one left it. */
function edits(...changes: Partial<DreamAnalysis>[]): DreamMutation[] {
  let current = known;
  return changes.map((change, index) => {
    const edit = editOf(current, change, index + 1);
    current = edit.payload.dream!;
    return edit;
  });
}

/** jsonb gives the keys of an object back shortest first, then in byte order. */
const asJsonb = <T,>(value: T): T => JSON.parse(JSON.stringify(value, (_key, entry) => entry && typeof entry === 'object' && !Array.isArray(entry)
  ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1))) : entry));

const note = (index: number) => ({ id: `11111111-1111-4111-8111-${String(index).padStart(12, '0')}`, text: `Note ${index}`, createdAt: index, updatedAt: index });

// The chat turn and the queued edit leave on the same token: a browser journey cannot order them.
function setup(initial: DreamMutation[], ensureRemoteImage = async (dream: DreamAnalysis) => dream) {
  let revision = 1;
  let row: Row = { id: 42, revision_id: 'r1', created_at: new Date(1).toISOString(), client_request_id: 'dream-a',
    transcript: known.transcript, title: known.title, interpretation: '', shareable_quote: '', image_url: null,
    chat_history: [], dream_type: known.dreamType, is_favorite: false };
  const change = (values: Record<string, unknown>) => { row = { ...row, ...asJsonb(values), revision_id: `r${++revision}` }; };
  let deleted = false;
  const receipts = new Map<string, Record<string, unknown>>();
  let afterReply = () => {};
  const rpc = jest.fn(async (_name: string, { mutations }: { mutations: WireMutation[] }) => {
    const data = mutations.map((mutation) => {
      const stored = receipts.get(mutation.client_request_id);
      if (stored) return stored;
      const conflict = mutation.base_revision !== row.revision_id;
      if (!conflict && mutation.operation === 'delete') deleted = true;
      else if (!conflict) change(mutation.payload);
      const reply = { mutation_id: mutation.mutation_id, client_request_id: mutation.client_request_id, operation: mutation.operation,
        status: conflict ? 'conflict' : 'ack', remote_id: 42, dream: { ...row }, ...(conflict ? { error: 'Dream revision conflict' } : {}) };
      receipts.set(mutation.client_request_id, reply);
      return reply;
    });
    afterReply();
    return { data, error: null };
  });
  let stored = JSON.stringify(initial);
  let dreams: DreamAnalysis[] = initial.at(-1)!.operation === 'delete' ? [] : [{ ...initial.at(-1)!.payload.dream! }];
  const save = jest.fn(async (pending: DreamMutation[]) => { stored = JSON.stringify(pending); });
  const start = () => {
    const options: JournalSyncOptions = { canUseRemoteSync: true, hasNetwork: true, userScope: 'user:a', resolveRemoteId: () => undefined,
      initialMutations: parsePendingDreamMutationsPayload(stored, 'user:a'),
      persistRemoteDreams: async (updater) => { dreams = typeof updater === 'function' ? updater(dreams) : updater; } };
    const engine = createJournalSyncEngine({
      savePendingDreamMutations: save,
      ...createJournalMutationTransport({ getClient: () => ({ rpc }) as unknown as SupabaseClient, ensureRemoteImage }),
      createDreamInSupabase: jest.fn(), updateDreamInSupabase: jest.fn(), deleteDreamFromSupabase: jest.fn(),
      reportSyncQueueMetrics: jest.fn(), recordSyncReplayMetrics: jest.fn(), logger: { warn: jest.fn() },
    }, options);
    return { engine, options, commands: engine.bind(options, { id: 'a' }) };
  };
  return { start, change, rpc, save, row: () => row, deleted: () => deleted, dream: () => dreams[0], queue: () => JSON.parse(stored) as DreamMutation[],
    requests: () => rpc.mock.calls.flatMap(([, { mutations }]) => mutations),
    afterEachReply: (run: () => void) => { afterReply = run; } };
}

describe('queued edits refused because the server row moved elsewhere', () => {
  it('sends a favourite again on the row a chat turn left, and keeps both', async () => {
    const state = setup(edits({ isFavorite: true }));
    state.change({ chat_history: [question] });
    state.change({ chat_history: [question, answer] });
    let waiting: DreamAnalysis | undefined;
    state.afterEachReply(() => { waiting = state.dream(); });

    await state.start().commands.syncPendingMutations();

    // Before the second answer, an edit made on screen already starts from the server's version.
    expect(waiting).toMatchObject({ revisionId: 'r3', isFavorite: true, chatHistory: [question, answer], syncState: 'pending' });
    expect(state.queue()).toEqual([]);
    expect(state.row()).toMatchObject({ is_favorite: true, chat_history: [question, answer] });
    expect(state.dream()).toMatchObject({ id: 1, revisionId: 'r4', isFavorite: true, chatHistory: [question, answer], syncState: 'clean' });
    expect(state.dream().conflictRemoteDream).toBeUndefined();
    const [first, second] = state.requests();
    expect(state.requests()).toHaveLength(2);
    expect(second).toMatchObject({ mutation_id: first.mutation_id, base_revision: 'r3', payload: { chat_history: [question, answer] } });
    expect(second.client_request_id).not.toBe(first.client_request_id);
  });

  it('follows a turn that also ends in between, then stops and shows the conflict', async () => {
    const turn = setup(edits({ isFavorite: true }));
    turn.change({ chat_history: [question] });
    turn.afterEachReply(() => { if (turn.rpc.mock.calls.length === 1) turn.change({ chat_history: [question, answer] }); });
    await turn.start().commands.syncPendingMutations();
    expect(turn.rpc).toHaveBeenCalledTimes(3);
    expect(turn.dream()).toMatchObject({ isFavorite: true, chatHistory: [question, answer], syncState: 'clean' });

    const restless = setup(edits({ isFavorite: true }));
    restless.change({ chat_history: [question] });
    restless.afterEachReply(() => restless.change({ chat_history: [question] }));
    await restless.start().commands.syncPendingMutations();
    expect(restless.rpc).toHaveBeenCalledTimes(3);
    expect(restless.queue()[0].status).toBe('blocked');
    expect(restless.dream()).toMatchObject({ isFavorite: true, syncState: 'conflict' });
    expect(restless.row().is_favorite).toBe(false);
  });

  it('moves every waiting edit of the dream, each from its own base, with one made during the request', async () => {
    const [favourite, title, titleAgain] = edits({ isFavorite: true }, { title: 'High tide' }, { title: 'Spring tide' });
    const state = setup([favourite, title]);
    state.change({ chat_history: [question, answer] });
    const { commands } = state.start();
    let queued: Promise<void> | undefined;
    state.afterEachReply(() => { queued ??= commands.queueOfflineOperation(titleAgain, () => [titleAgain.payload.dream!]); });

    await commands.syncPendingMutations();
    await queued;

    expect(state.queue()).toEqual([]);
    expect(state.row()).toMatchObject({ is_favorite: true, title: 'Spring tide', chat_history: [question, answer] });
    expect(state.dream()).toMatchObject({ isFavorite: true, title: 'Spring tide', chatHistory: [question, answer], syncState: 'clean' });
    expect(state.requests().slice(2).map((request) => request.payload.title)).toEqual(['Tide', 'High tide', 'Spring tide']);
  });

  it('shows the server version to an edit still being stored when the earlier one moved', async () => {
    const [favourite, title] = edits({ isFavorite: true }, { title: 'High tide' });
    const state = setup([favourite]);
    state.change({ chat_history: [question, answer] });
    const { commands } = state.start();
    let stored!: () => void;
    let queued: Promise<void> | undefined;
    let seen: DreamAnalysis | undefined;
    state.afterEachReply(() => {
      if (queued) return;
      state.save.mockImplementationOnce(() => new Promise<void>((resolve) => { stored = resolve; }));
      queued = commands.queueOfflineOperation(title, () => [title.payload.dream!]).then(() => { seen = state.dream(); });
    });
    const replay = commands.syncPendingMutations();
    for (let turn = 0; turn < 100 && state.dream().revisionId !== 'r2'; turn += 1) await Promise.resolve();
    stored();
    await queued;
    // The next edit is built on this copy: the older conversation would travel with it.
    expect(seen).toMatchObject({ title: 'High tide', isFavorite: true, revisionId: 'r2', chatHistory: [question, answer] });
    await replay;
    expect(state.row()).toMatchObject({ is_favorite: true, title: 'High tide', chat_history: [question, answer] });
  });

  // The last edit undoes the one before: only their order says what the person wants.
  it.each<[string, Partial<DreamAnalysis>, Partial<DreamAnalysis>, Record<string, unknown>]>([
    ['a favourite', { isFavorite: true }, { isFavorite: false }, { is_favorite: false }],
    ['a note', { personalNotes: [note(1)] }, { personalNotes: [] }, { personal_notes: [] }],
    ['a title', { title: 'High tide' }, { title: 'Tide' }, { title: 'Tide' }],
  ])('keeps the last word on %s changed twice around an accepted edit', async (_case, change, undo, expected) => {
    const [writing, first] = edits({ transcript: 'The tide came in' }, change);
    const state = setup([writing]);
    const { commands } = state.start();
    let queued: Promise<void> | undefined;
    state.afterEachReply(() => { queued ??= commands.queueOfflineOperation(first, () => [first.payload.dream!]); });
    await commands.syncPendingMutations();
    await queued;

    // The first change waits, and the phone's copy already has the revision of the accepted edit.
    const last = editOf(state.dream(), undo, 3);
    await commands.queueOfflineOperation(last, () => [last.payload.dream!]);
    expect(state.queue().map((entry) => entry.baseRevision)).toEqual(['r2', 'r2']);
    state.rpc.mockImplementationOnce(async () => ({ data: null, error: { message: 'Network request failed' } }) as never);
    await commands.syncPendingMutations();
    await commands.syncPendingMutations();

    expect(state.queue()).toEqual([]);
    expect(state.row()).toMatchObject({ transcript: 'The tide came in', ...expected });
    expect(state.dream()).toMatchObject({ transcript: 'The tide came in', ...undo, syncState: 'clean' });
  });

  it('shows the conflict of an older edit once a later one was accepted, and keeps the later one', async () => {
    const [favourite] = edits({ isFavorite: true });
    const state = setup([favourite]);
    state.change({ chat_history: [question, answer] });
    // As an earlier version could store them: the second was made on the row the first had not reached.
    const undone = editOf({ ...known, revisionId: 'r2', isFavorite: true, chatHistory: [question, answer] }, { isFavorite: false }, 2);
    const { commands } = state.start();
    await commands.persistPendingMutations([favourite, undone]);
    await commands.syncPendingMutations();
    expect(state.requests()).toHaveLength(2);
    expect(state.row()).toMatchObject({ is_favorite: false, revision_id: 'r3' });
    expect(state.queue()).toEqual([expect.objectContaining({ id: 'edit-1', status: 'blocked' })]);
  });

  it.each([
    ['sent with', false], ['queued during the request of', true],
  ])('never sends an old copy of the dream as current when it is %s an accepted edit', async (_case, duringRequest) => {
    const server = { chat_history: [question, answer], interpretation: 'The sea returns' };
    const favourite = editOf({ ...known, revisionId: 'r2', chatHistory: server.chat_history, interpretation: server.interpretation }, { isFavorite: true }, 2);
    // Written after a full read had laid an older stored edit back over the phone's copy.
    const [title] = edits({ title: 'High tide' });
    let queued: Promise<void> | undefined;
    const state = setup(duringRequest ? [favourite] : [favourite, title], async (dream) => {
      if (duringRequest) await (queued ??= commands.queueOfflineOperation(title, () => [title.payload.dream!]));
      return dream;
    });
    state.change(server);
    const { commands } = state.start();
    await commands.syncPendingMutations();
    // An edit made now starts from this copy: it must not carry the server's new revision.
    if (duringRequest) expect(state.dream()).toMatchObject({ title: 'High tide', chatHistory: [], revisionId: 'r1' });
    await commands.syncPendingMutations();

    expect(state.queue()).toEqual([]);
    expect(state.row()).toMatchObject({ ...server, is_favorite: true, title: 'High tide' });
    expect(state.dream()).toMatchObject({ isFavorite: true, title: 'High tide', chatHistory: [question, answer],
      interpretation: 'The sea returns', syncState: 'clean' });
  });

  it.each([
    ['the same field changed on both sides', edits({ title: 'High tide' })],
    ['a later edit of the dream touches it', edits({ isFavorite: true }, { title: 'High tide' })],
    ['an earlier edit is already in conflict', edits({ title: 'High tide' }, { isFavorite: true }).map((entry, index) =>
      index === 0 ? { ...entry, status: 'blocked' as const } : entry)],
    ['the edit was queued by an earlier version', edits({ isFavorite: true }).map(({ before: _before, ...entry }) => entry)],
  ])('keeps the conflict when %s', async (_case, queue) => {
    const state = setup(queue);
    state.change({ title: 'Ebb' });
    const sent = queue.filter((entry) => entry.status === 'pending').length;

    await state.start().commands.syncPendingMutations();

    expect(state.requests()).toHaveLength(sent);
    expect(state.row()).toMatchObject({ title: 'Ebb', is_favorite: false });
    expect(state.queue().map((entry) => entry.status)).toEqual(queue.map(() => 'blocked'));
    expect(state.queue().map((entry) => entry.payload.dream)).toEqual(queue.map((entry) => entry.payload.dream));
    expect(state.dream()).toMatchObject({ ...queue.at(-1)!.payload.dream, syncState: 'conflict', conflictRemoteDream: { title: 'Ebb', revisionId: 'r2' } });
  });

  it('adds a note beside those written elsewhere, and shows the conflict when a dream cannot hold them all', async () => {
    const elsewhere = Array.from({ length: 50 }, (_, index) => note(index + 2));

    const beside = setup(edits({ personalNotes: [note(1)] }));
    beside.change({ personal_notes: elsewhere.slice(0, 1) });
    await beside.start().commands.syncPendingMutations();
    expect(beside.row().personal_notes).toEqual([note(1), note(2)]);
    expect(beside.dream()).toMatchObject({ personalNotes: [note(1), note(2)], syncState: 'clean' });

    const full = setup(edits({ personalNotes: [note(1)] }));
    full.change({ personal_notes: elsewhere });
    await full.start().commands.syncPendingMutations();
    expect(full.row().personal_notes).toEqual(elsewhere);
    expect(full.dream()).toMatchObject({ personalNotes: [note(1)], syncState: 'conflict' });
  });

  it('keeps a picture already uploaded and does not upload it again', async () => {
    const reference = 'supabase-storage://dream-images/a/dream-42.jpg';
    const upload = jest.fn(async (dream: DreamAnalysis) => dream.imageUrl.startsWith('file:') ? { ...dream, imageUrl: reference } : dream);
    const state = setup(edits({ imageUrl: 'file:///picked.jpg', thumbnailUrl: 'file:///picked.jpg' }, { isFavorite: true }), upload);
    state.change({ chat_history: [question, answer] });

    await state.start().commands.syncPendingMutations();

    expect(state.row()).toMatchObject({ image_url: reference, is_favorite: true, chat_history: [question, answer] });
    expect(state.dream()).toMatchObject({ imageUrl: reference, isFavorite: true, syncState: 'clean' });
    // Once for each edit of the refused request, as before; never for the new one.
    expect(upload.mock.calls.filter(([dream]) => dream.imageUrl.startsWith('file:'))).toHaveLength(2);
  });

  it('continues after the app stops between the refusal and the saved queue', async () => {
    const state = setup(edits({ isFavorite: true }));
    state.change({ chat_history: [question, answer] });
    const { engine, commands } = state.start();
    state.afterEachReply(() => engine.setMounted(false));
    await commands.syncPendingMutations();
    expect(state.queue()[0].clientRequestId).toBe('receipt-1');

    state.afterEachReply(() => {});
    state.change({ chat_history: [question, answer, { ...question, id: 'question-2' }] });
    // The stored receipt answers with the older row first.
    await state.start().commands.syncPendingMutations();
    expect(state.queue()).toEqual([]);
    expect(state.row()).toMatchObject({ is_favorite: true, chat_history: [question, answer, { id: 'question-2' }] });
  });

  it('sends nothing more once the account changed', async () => {
    const state = setup(edits({ isFavorite: true }));
    state.change({ chat_history: [question, answer] });
    const { engine, options, commands } = state.start();
    let other!: ReturnType<typeof engine.bind>;
    state.save.mockImplementationOnce(async () => {}).mockImplementationOnce(async () => {
      engine.activate('user:b', true);
      other = engine.bind({ ...options, userScope: 'user:b' }, { id: 'b' });
    });

    await commands.syncPendingMutations();

    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(other.pendingMutationsRef.current).toEqual([]);
    expect(state.row().is_favorite).toBe(false);
  });

  it('moves a favourite put on a dream just recorded, which never had one', async () => {
    const recorded = { ...known, isFavorite: undefined };
    const state = setup([editOf(recorded, { isFavorite: true }, 1)]);
    state.change({ chat_history: [question, answer] });
    await state.start().commands.syncPendingMutations();
    expect(state.row()).toMatchObject({ is_favorite: true, chat_history: [question, answer] });
    expect(state.dream()).toMatchObject({ isFavorite: true, syncState: 'clean' });
  });

  it('moves the symbols opened one after the other, whatever the order of the keys the server returns', async () => {
    const symbols = ['Grandma', 'Harbour'].map((name) => ({ name, meaning: 'Care', key: name.toLowerCase(), sourceExcerpt: `my ${name}`, language: 'en' }));
    const [first, second] = symbols.map((symbol, index) => ({ ...symbol, confirmedAt: index + 1 }));
    const analysed = { ...known, symbols };
    const opened = editOf(analysed, { symbols: [first, symbols[1]] }, 1);
    const state = setup([opened, editOf(opened.payload.dream!, { symbols: [first, second] }, 2)]);
    state.afterEachReply(() => { if (state.rpc.mock.calls.length === 1) state.change({ chat_history: [question, answer] }); });
    await state.start().commands.syncPendingMutations();
    expect(state.queue()).toEqual([]);
    expect(state.row()).toMatchObject({ analysis_details: { symbols: [first, second] }, chat_history: [question, answer] });
    expect(state.dream()).toMatchObject({ symbols: [first, second], syncState: 'clean' });
  });

  it('deletes a dream whose conversation alone went on, and gives it back when its writing changed', async () => {
    const [edit] = edits({ isFavorite: true });
    const deletion: DreamMutation = { ...edit, operation: 'delete', before: undefined, payload: { dreamId: 1, remoteId: 42, tombstone: known } };
    const talked = setup([deletion]);
    talked.change({ chat_history: [question] });
    talked.afterEachReply(() => { if (talked.rpc.mock.calls.length === 1) talked.change({ chat_history: [question, answer], interpretation: 'The sea returns' }); });
    await talked.start().commands.syncPendingMutations();
    expect(talked.deleted()).toBe(true);
    expect(talked.queue()).toEqual([]);
    expect(talked.dream()).toBeUndefined();

    for (const written of [{ title: 'Ebb' }, { transcript: 'The tide came in' }, { personal_notes: [note(1)] }]) {
      const rewritten = setup([deletion]);
      rewritten.change(written);
      await rewritten.start().commands.syncPendingMutations();
      expect(rewritten.deleted()).toBe(false);
      expect(rewritten.queue()).toEqual([expect.objectContaining({ operation: 'delete', status: 'blocked' })]);
      expect(rewritten.dream()).toMatchObject({ remoteId: 42, syncState: 'conflict' });
    }
  });

  it.each([
    ['is placed on the row a full read brings', { isFavorite: true }, { is_favorite: true, title: 'Ebb' }, 'clean'],
    ['shows the conflict when that row changed the same field', { title: 'High tide' }, { is_favorite: false, title: 'Ebb' }, 'conflict'],
  ])('an edit made while the phone did not know its dream was on the server %s', async (_case, change, expected, syncState) => {
    const state = setup([editOf({ ...known, remoteId: undefined, revisionId: undefined }, change, 1)]);
    const server = { title: 'Ebb', chat_history: [question, answer], interpretation: 'The sea returns' };
    state.change(server);
    const { commands } = state.start();
    commands.subscribeSnapshot({ userScope: 'user:a', dreams: [{ ...known, revisionId: 'r2', title: 'Ebb' }] }, true);
    for (let turn = 0; turn < 200 && state.dream().syncState !== syncState; turn += 1) await Promise.resolve();
    expect(state.row()).toMatchObject({ ...server, ...expected });
    expect(state.dream()).toMatchObject({ ...change, remoteId: 42, syncState });
    if (syncState === 'clean') return;

    // Another edit starts from this copy, which has no exchange: it must be refused as well.
    const next = editOf(state.dream(), { isFavorite: true }, 2);
    await commands.queueOfflineOperation(next, () => [next.payload.dream!]);
    await commands.syncPendingMutations();
    expect(state.row()).toMatchObject({ ...server, ...expected });
    expect(state.dream()).toMatchObject({ title: 'High tide', isFavorite: true, syncState: 'conflict' });
  });

  it('stores only the replaced values, and nothing for a picture held in its field', () => {
    expect(edits({ title: 'High tide', theme: 'surreal' })[0].before).toEqual({ title: 'Tide', theme: null });
    expect(valuesBeforeEdit({ ...known, imageUrl: 'data:image/png;base64,AAAA' }, known)).toBeUndefined();
  });
});
