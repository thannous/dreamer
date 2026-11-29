import type { SupabaseClient } from '@supabase/supabase-js';
import { createJournalMutationTransport } from '../mutationTransport';
import { createDreamMutation } from '@/apps/dreamer/core/dream/utils';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

const dream: DreamAnalysis = {
  id: 1, clientRequestId: 'dream-a', transcript: 't', title: 'a',
  interpretation: '', shareableQuote: '', imageUrl: '', dreamType: 'Symbolic Dream',
  chatHistory: [], isFavorite: false,
};
const row = { id: 42, created_at: '2020-01-01T00:00:00.000Z', transcript: 't', title: 'a',
  interpretation: '', shareable_quote: '', image_url: null, chat_history: [],
  dream_type: 'Symbolic Dream', is_favorite: false, client_request_id: 'dream-a', revision_id: 'revision-old-server' };
const mutation = () => createDreamMutation({
  id: 'mutation-a', userScope: 'user:a', entityType: 'dream', entityKey: 'client:dream-a',
  operation: 'create', clientRequestId: 'receipt-a', clientUpdatedAt: 1,
  payload: { dream }, status: 'pending', retryCount: 0, createdAt: 1,
});
const ensureRemoteImage = jest.fn(async (value: DreamAnalysis) => value);

function directClient(missingMemory = false) {
  const single = jest.fn()
    .mockResolvedValueOnce(missingMemory
      ? { data: null, error: { code: 'PGRST204', message: 'memory missing from schema cache' } }
      : { data: row, error: null })
    .mockResolvedValue({ data: row, error: null });
  const upsert = jest.fn((_payload: Record<string, unknown>) => ({ select: () => ({ single }) }));
  return { from: jest.fn(() => ({ upsert })), upsert };
}

describe('journal mutation transport factory', () => {
  // Real UI/backend E2E runs the current migration; it cannot emulate an old RPC discarding an unknown field.
  it('refuses an old server acknowledgement that discarded personal notes', async () => {
    const pending = mutation();
    pending.payload.dream = { ...dream, personalNotes: [{ id: '11111111-1111-4111-8111-111111111111', text: 'Keep me', createdAt: 100, updatedAt: 100 }] };
    const client = { rpc: jest.fn().mockResolvedValue({ error: null, data: [{ mutation_id: pending.id, client_request_id: pending.clientRequestId, operation: 'create', status: 'ack', dream: row }] }) };
    const result = await createJournalMutationTransport({ getClient: () => client as unknown as SupabaseClient, ensureRemoteImage })
      .syncDreamMutationsInSupabase([pending], 'a');
    expect(result[0]).toMatchObject({ status: 'failed', error: 'Personal notes require the journal schema update' });
    expect(result[0].dream).toBeUndefined();
    expect(result[0].incompleteAck).toEqual({ remoteId: 42, revisionId: 'revision-old-server' });
    expect(pending.payload.dream.personalNotes?.[0].text).toBe('Keep me');
  });

  it('retains optional-column compatibility across calls, isolated per factory', async () => {
    const client = directClient(true);
    const transport = createJournalMutationTransport({
      getClient: () => client as unknown as SupabaseClient, ensureRemoteImage,
    });
    await transport.syncDreamMutationsInSupabase([mutation()], 'a');
    await transport.syncDreamMutationsInSupabase([mutation()], 'a');
    expect(client.upsert).toHaveBeenCalledTimes(3);
    expect(client.upsert.mock.calls[0][0]).toHaveProperty('memory');
    expect(client.upsert.mock.calls[1][0]).not.toHaveProperty('memory');
    expect(client.upsert.mock.calls[2][0]).not.toHaveProperty('memory');
    const fresh = directClient();
    await createJournalMutationTransport({ getClient: () => fresh as unknown as SupabaseClient,
      ensureRemoteImage }).syncDreamMutationsInSupabase([mutation()], 'a');
    expect(fresh.upsert.mock.calls[0][0]).toHaveProperty('memory');
  });

  it('sends nothing while a picture cannot be uploaded, then stops waiting for it after three attempts', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: [], error: null });
    const client = { rpc };
    const refuse = jest.fn(async (value: DreamAnalysis, _userId?: string, options?: { failOnUploadError?: boolean }) => {
      if (options?.failOnUploadError) throw new Error('bucket unavailable');
      return { ...value, imageUrl: '' };
    });
    const transport = createJournalMutationTransport({ getClient: () => client as unknown as SupabaseClient, ensureRemoteImage: refuse });

    const keep = { keepLocalImageOnUploadFailure: true };

    // The dream stays queued with its local picture: acknowledging it without the image would lose the photo.
    await expect(transport.syncDreamMutationsInSupabase([mutation()], 'a', keep)).rejects.toThrow('bucket unavailable');
    expect(rpc).not.toHaveBeenCalled();

    // One picture Storage keeps refusing must not hold every later change back.
    await transport.syncDreamMutationsInSupabase([{ ...mutation(), retryCount: 3 }], 'a', keep);
    expect(refuse).toHaveBeenLastCalledWith(dream, 'a', { failOnUploadError: false });
    expect(rpc).toHaveBeenCalledTimes(1);

    // A caller that builds a fresh mutation each time (guest migration) never waits: it would wait forever.
    await transport.syncDreamMutationsInSupabase([mutation()], 'a');
    expect(refuse).toHaveBeenLastCalledWith(dream, 'a', { failOnUploadError: false });
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('resolves the injected client after asynchronous media preparation', async () => {
    const oldRpc = jest.fn();
    const newRpc = jest.fn().mockResolvedValue({ data: [], error: null });
    let client = { rpc: oldRpc };
    const prepare = jest.fn(async (value: DreamAnalysis) => {
      client = { rpc: newRpc };
      return value;
    });
    await createJournalMutationTransport({ getClient: () => client as unknown as SupabaseClient,
      ensureRemoteImage: prepare }).syncDreamMutationsInSupabase([mutation()], 'a');
    expect(oldRpc).not.toHaveBeenCalled();
    expect(newRpc).toHaveBeenCalledWith('sync_dream_mutations', expect.objectContaining({ mutations: expect.any(Array) }));
    expect(prepare).toHaveBeenCalledWith(dream, 'a', { failOnUploadError: false });
  });

  it('does not silently fall back on an authorization error', async () => {
    const client = { rpc: jest.fn().mockResolvedValue({ data: null,
      error: { code: '42501', message: 'permission denied' } }), from: jest.fn() };
    await expect(createJournalMutationTransport({ getClient: () => client as unknown as SupabaseClient,
      ensureRemoteImage }).syncDreamMutationsInSupabase([mutation()], 'a')).rejects.toThrow('permission denied');
    expect(client.from).not.toHaveBeenCalled();
  });
});
