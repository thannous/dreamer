import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { mapRowToDream, mapDreamToRow, mapDreamToSyncPayload, parseSyncResult } from './dreamMapper';
import { formatError, type CodedError } from '@/apps/dreamer/features/journal/remote/errors';
import type { SyncMutationResult } from '@/apps/dreamer/features/journal/sync/contracts';
import { buildDreamMutationEntityKey, getMutationDreamId, getMutationRemoteId, normalizeDreamMemoryMetadata, startedFromCopy } from '@/apps/dreamer/core/dream/utils';
import type { DreamAnalysis, DreamMutation } from '@/apps/dreamer/core/types';
import { toStoredImageReference } from '../media/imageReference';
import { DREAM_IMAGE_UPLOAD_ATTEMPTS, type EnsureRemoteImageOptions } from '../media/mediaUpload';

export interface JournalMutationTransportDependencies {
  getClient: () => SupabaseClient;
  ensureRemoteImage: (dream: DreamAnalysis, userId?: string, options?: EnsureRemoteImageOptions) => Promise<DreamAnalysis>;
}

/** Per-instance compatibility flags retain the lifetime of the historical service. */
// A failed upload leaves the mutation queued with its local picture for the
// first attempts. After that the dream goes without it, so one image Storage
// keeps refusing cannot hold every later change of the journal back.
const imageUploadOptions = (mutation: DreamMutation, sync: JournalMutationSyncOptions): EnsureRemoteImageOptions => ({
  failOnUploadError: sync.keepLocalImageOnUploadFailure === true
    && (mutation.retryCount ?? 0) < DREAM_IMAGE_UPLOAD_ATTEMPTS,
});

export type JournalMutationSyncOptions = {
  /**
   * Only for callers that keep the mutation, and count its attempts, when the
   * sync throws: the queue replay and the direct edit that falls back to the
   * queue. A caller that builds a fresh mutation on every call would wait for
   * a refused picture forever.
   */
  keepLocalImageOnUploadFailure?: boolean;
};

export function createJournalMutationTransport({ getClient, ensureRemoteImage }: JournalMutationTransportDependencies) {
  const DREAMS_TABLE = 'dreams';
  const createNotFoundError = (message: string): CodedError => {
    const error = new Error(message) as CodedError;
    error.code = 'NOT_FOUND';
    return error;
  };

  let imageGenerationFailedColumnAvailable = true;
  let clientUpdatedAtColumnAvailable = true;
  let memoryColumnAvailable = true;

  const isMissingImageGenerationColumnError = (error: PostgrestError | null): boolean => {
    if (!error) return false;
    if (error.code !== 'PGRST204') return false;
    return /image_generation_failed|image_source/.test(error.message ?? '');
  };

  const isMissingClientUpdatedAtColumnError = (error: PostgrestError | null): boolean => {
    if (!error) return false;

    const combinedText = [error.message, error.details, error.hint]
      .filter((value): value is string => typeof value === 'string' && value.length > 0)
      .join(' ')
      .toLowerCase();

    if (!combinedText.includes('client_updated_at')) {
      return false;
    }

    return (
      error.code === 'PGRST204' ||
      error.code === '42703' ||
      combinedText.includes('schema cache') ||
      combinedText.includes('does not exist')
    );
  };

  const isMissingMemoryColumnError = (error: PostgrestError | null): boolean => {
    if (!error) return false;

    const combinedText = [error.message, error.details, error.hint]
      .filter((value): value is string => typeof value === 'string' && value.length > 0)
      .join(' ')
      .toLowerCase();

    if (!combinedText.includes('memory')) {
      return false;
    }

    return (
      error.code === 'PGRST204' ||
      error.code === '42703' ||
      combinedText.includes('schema cache') ||
      combinedText.includes('does not exist')
    );
  };

  const shouldRetryDreamWriteWithoutOptionalColumn = (
    error: PostgrestError | null,
    options: { includeImageColumn: boolean; includeClientUpdatedAtColumn: boolean; includeMemoryColumn: boolean }
  ): Partial<typeof options> | null => {
    if (
      options.includeImageColumn &&
      imageGenerationFailedColumnAvailable &&
      isMissingImageGenerationColumnError(error)
    ) {
      imageGenerationFailedColumnAvailable = false;
      return { includeImageColumn: false };
    }

    if (
      options.includeClientUpdatedAtColumn &&
      clientUpdatedAtColumnAvailable &&
      isMissingClientUpdatedAtColumnError(error)
    ) {
      clientUpdatedAtColumnAvailable = false;
      return { includeClientUpdatedAtColumn: false };
    }

    if (
      options.includeMemoryColumn &&
      memoryColumnAvailable &&
      isMissingMemoryColumnError(error)
    ) {
      memoryColumnAvailable = false;
      return { includeMemoryColumn: false };
    }

    return null;
  };

  const isSingleObjectResultError = (error: PostgrestError | null): boolean => {
    if (!error) return false;
    const message = (error.message ?? '').toLowerCase();
    return (
      error.code === 'PGRST116' ||
      error.code === 'PGRST301' ||
      message.includes('single json object') ||
      message.includes('0 rows') ||
      message.includes('no rows')
    );
  };

  const isMissingSyncMutationsRpcError = (error: PostgrestError | null): boolean => {
    if (!error) return false;

    const combinedText = [error.message, error.details, error.hint]
      .filter((value): value is string => typeof value === 'string' && value.length > 0)
      .join(' ')
      .toLowerCase();

    if (!combinedText.includes('sync_dream_mutations')) {
      return false;
    }

    return (
      error.code === 'PGRST202' ||
      error.code === '42883' ||
      combinedText.includes('could not find the function') ||
      combinedText.includes('does not exist')
    );
  };

  const getDreamClientRequestId = (mutation: DreamMutation): string | undefined =>
    mutation.payload.dream?.clientRequestId ?? mutation.payload.tombstone?.clientRequestId;

  const applyResolvedRemoteId = (
    mutation: DreamMutation,
    remoteId: number
  ): DreamMutation => {
    if (mutation.operation === 'create' || getMutationRemoteId(mutation) === remoteId) {
      return mutation;
    }

    const dream = mutation.payload.dream
      ? {
          ...mutation.payload.dream,
          remoteId,
        }
      : undefined;
    const tombstone = mutation.payload.tombstone
      ? {
          ...mutation.payload.tombstone,
          remoteId,
        }
      : undefined;

    return {
      ...mutation,
      entityKey: dream ? buildDreamMutationEntityKey(dream) : `remote:${remoteId}`,
      payload: {
        ...mutation.payload,
        remoteId,
        ...(dream ? { dream } : {}),
        ...(tombstone ? { tombstone } : {}),
      },
    };
  };

  const rememberRemoteId = (
    mutation: DreamMutation,
    remoteId: number,
    idsByDreamId: Map<number, number>,
    idsByClientRequestId: Map<string, number>
  ) => {
    const dreamId = getMutationDreamId(mutation);
    const dreamClientRequestId = getDreamClientRequestId(mutation);

    if (dreamId != null && !dreamClientRequestId && getMutationRemoteId(mutation) == null) {
      idsByDreamId.set(dreamId, remoteId);
    }

    if (dreamClientRequestId) {
      idsByClientRequestId.set(dreamClientRequestId, remoteId);
    }
  };

  const forgetRemoteId = (
    mutation: DreamMutation,
    idsByDreamId: Map<number, number>,
    idsByClientRequestId: Map<string, number>
  ) => {
    const dreamId = getMutationDreamId(mutation);
    const dreamClientRequestId = getDreamClientRequestId(mutation);

    if (dreamId != null && !dreamClientRequestId && getMutationRemoteId(mutation) == null) {
      idsByDreamId.delete(dreamId);
    }

    if (dreamClientRequestId) {
      idsByClientRequestId.delete(dreamClientRequestId);
    }
  };

  const hydrateKnownRemoteId = (
    mutation: DreamMutation,
    idsByDreamId: Map<number, number>,
    idsByClientRequestId: Map<string, number>
  ): DreamMutation => {
    const existingRemoteId = getMutationRemoteId(mutation);
    if (existingRemoteId != null) {
      return mutation;
    }

    const dreamId = getMutationDreamId(mutation);
    const dreamClientRequestId = getDreamClientRequestId(mutation);
    const resolvedRemoteId =
      (dreamClientRequestId ? idsByClientRequestId.get(dreamClientRequestId) : undefined) ??
      (!dreamClientRequestId && dreamId != null ? idsByDreamId.get(dreamId) : undefined);

    return resolvedRemoteId != null ? applyResolvedRemoteId(mutation, resolvedRemoteId) : mutation;
  };

  type AcknowledgedDreamState = {
    remoteId?: number;
    revisionId?: string;
    /** The revision the accepted change started from. */
    startedFrom?: string;
  };

  const getMutationEntityAliases = (mutation: DreamMutation): string[] => {
    const aliases: string[] = [];
    const dreamId = getMutationDreamId(mutation);
    const remoteId = getMutationRemoteId(mutation);
    const dreamClientRequestId = getDreamClientRequestId(mutation);

    if (remoteId == null && !dreamClientRequestId) {
      aliases.push(`entity:${mutation.entityKey}`);
      if (dreamId != null) aliases.push(`local:${dreamId}`);
    }
    if (remoteId != null) aliases.push(`remote:${remoteId}`);
    if (dreamClientRequestId) aliases.push(`client:${dreamClientRequestId}`);
    return aliases;
  };

  const hydrateAcknowledgedDreamState = (
    mutation: DreamMutation,
    statesByAlias: Map<string, AcknowledgedDreamState>
  ): DreamMutation => {
    const state = getMutationEntityAliases(mutation)
      .map((alias) => statesByAlias.get(alias))
      .find((candidate): candidate is AcknowledgedDreamState => candidate != null);

    if (!state || mutation.operation === 'create' ||
      (getMutationRemoteId(mutation) != null && state.remoteId != null &&
        getMutationRemoteId(mutation) !== state.remoteId)) {
      return mutation;
    }

    // An update made from another copy of the dream keeps its own base: with the new revision,
    // its older row would pass for current and replace what the server gained since.
    const revisionId = mutation.operation !== 'update' || startedFromCopy(mutation, state.startedFrom)
      ? state.revisionId : undefined;
    const withRemoteId =
      state.remoteId != null ? applyResolvedRemoteId(mutation, state.remoteId) : mutation;
    const dream = withRemoteId.payload.dream
      ? {
          ...withRemoteId.payload.dream,
          ...(state.remoteId != null ? { remoteId: state.remoteId } : {}),
          ...(revisionId ? { revisionId } : {}),
        }
      : undefined;
    const tombstone = withRemoteId.payload.tombstone
      ? {
          ...withRemoteId.payload.tombstone,
          ...(state.remoteId != null ? { remoteId: state.remoteId } : {}),
          ...(revisionId ? { revisionId } : {}),
        }
      : undefined;

    return {
      ...withRemoteId,
      ...(revisionId ? { baseRevision: revisionId } : {}),
      payload: {
        ...withRemoteId.payload,
        ...(dream ? { dream } : {}),
        ...(tombstone ? { tombstone } : {}),
      },
    };
  };

  const createMissingRemoteIdResult = (mutation: DreamMutation): SyncMutationResult => ({
    mutationId: mutation.id,
    clientRequestId: mutation.clientRequestId,
    operation: mutation.operation,
    status: 'failed',
    error:
      mutation.operation === 'update'
        ? 'Missing remote id for update'
        : 'Missing remote id for delete',
  });

  const preserveAckDreamMemory = (
    result: SyncMutationResult,
    sourceMutation: DreamMutation | undefined
  ): SyncMutationResult => {
    if (result.status !== 'ack' || !result.dream || !sourceMutation?.payload.dream) {
      return result;
    }

    if (sourceMutation.payload.dream.personalNotes !== undefined && result.dream.personalNotes === undefined) {
      // An old server can acknowledge its known fields but cannot persist personal notes.
      // Keep the local mutation pending instead of silently discarding private writing.
      const remoteId = result.remoteId ?? result.dream.remoteId;
      return {
        ...result,
        status: 'failed',
        error: 'Personal notes require the journal schema update',
        // Retain only the acknowledged identity. The local writing stays authoritative
        // until a fresh receipt confirms notes against this server revision.
        ...(remoteId != null && result.dream.revisionId
          ? { incompleteAck: { remoteId, revisionId: result.dream.revisionId } }
          : {}),
        dream: undefined,
      };
    }

    if (normalizeDreamMemoryMetadata(result.dream.memory)) {
      return result;
    }

    const localMemory = normalizeDreamMemoryMetadata(sourceMutation.payload.dream.memory);
    if (!localMemory) {
      return result;
    }

    return {
      ...result,
      dream: {
        ...result.dream,
        memory: localMemory,
      },
    };
  };

  const mapMutationToSyncPayload = async (
    mutation: DreamMutation,
    userId: string | undefined,
    options: JournalMutationSyncOptions
  ): Promise<Record<string, unknown>> => {
    const shouldPrepareDream =
      mutation.operation === 'create' || mutation.operation === 'update';
    const preparedDream =
      shouldPrepareDream && mutation.payload.dream
        ? await ensureRemoteImage(mutation.payload.dream, userId, imageUploadOptions(mutation, options))
        : mutation.payload.dream;

    return {
      mutation_id: mutation.id,
      operation: mutation.operation,
      client_request_id: mutation.clientRequestId,
      entity_key: mutation.entityKey,
      base_revision: mutation.baseRevision ?? null,
      client_updated_at: new Date(mutation.clientUpdatedAt || Date.now()).toISOString(),
      payload:
        mutation.operation === 'delete'
          ? {
              remote_id: mutation.payload.remoteId ?? mutation.payload.tombstone?.remoteId ?? null,
              dream_id: mutation.payload.dreamId ?? mutation.payload.tombstone?.id ?? null,
            }
          : mapDreamToSyncPayload(preparedDream ?? mutation.payload.dream!, userId, true, memoryColumnAvailable),
    };
  };

  const syncDreamMutationsDirectly = async (
    mutations: DreamMutation[],
    userId: string | undefined,
    options: JournalMutationSyncOptions
  ): Promise<SyncMutationResult[]> => {
    const results: SyncMutationResult[] = [];

    for (const mutation of mutations) {
      if (mutation.operation === 'create' && mutation.payload.dream) {
        const preparedDream = await ensureRemoteImage(mutation.payload.dream, userId, imageUploadOptions(mutation, options));
        const upsert = (options: { includeImageColumn: boolean; includeClientUpdatedAtColumn: boolean; includeMemoryColumn: boolean }) =>
          getClient()
            .from(DREAMS_TABLE)
            .upsert(
              mapDreamToRow(
                preparedDream,
                userId,
                options.includeImageColumn,
                options.includeClientUpdatedAtColumn,
                options.includeMemoryColumn
              ),
              {
                onConflict: 'user_id,client_request_id',
              }
            )
            .select('*')
            .single();

        let writeOptions = {
          includeImageColumn: imageGenerationFailedColumnAvailable,
          includeClientUpdatedAtColumn: clientUpdatedAtColumnAvailable,
          includeMemoryColumn: memoryColumnAvailable,
        };
        let { data, error } = await upsert(writeOptions);

        let retryOptions = shouldRetryDreamWriteWithoutOptionalColumn(error, writeOptions);
        while ((error || !data) && retryOptions) {
          writeOptions = { ...writeOptions, ...retryOptions };
          ({ data, error } = await upsert(writeOptions));
          retryOptions = shouldRetryDreamWriteWithoutOptionalColumn(error, writeOptions);
        }

        if (error || !data) {
          throw formatError(error, 'Failed to create dream in Supabase');
        }

        const dream = mapRowToDream(data);
        results.push({
          mutationId: mutation.id,
          clientRequestId: mutation.clientRequestId,
          operation: mutation.operation,
          status: 'ack',
          dream,
          remoteId: dream.remoteId,
        });
        continue;
      }

      if (mutation.operation === 'update' && mutation.payload.dream) {
        const dreamToUpdate = mutation.payload.dream;
        if (!dreamToUpdate.remoteId) {
          throw new Error('Missing remote id for Supabase dream update');
        }

        const preparedDream = await ensureRemoteImage(dreamToUpdate, userId, imageUploadOptions(mutation, options));
        const update = (options: { includeImageColumn: boolean; includeClientUpdatedAtColumn: boolean; includeMemoryColumn: boolean }) =>
          getClient()
            .from(DREAMS_TABLE)
            .update(
              mapDreamToRow(
                preparedDream,
                undefined,
                options.includeImageColumn,
                options.includeClientUpdatedAtColumn,
                options.includeMemoryColumn
              )
            )
            .eq('id', dreamToUpdate.remoteId)
            .select('*')
            .single();

        let writeOptions = {
          includeImageColumn: imageGenerationFailedColumnAvailable,
          includeClientUpdatedAtColumn: clientUpdatedAtColumnAvailable,
          includeMemoryColumn: memoryColumnAvailable,
        };
        let { data, error } = await update(writeOptions);

        let retryOptions = shouldRetryDreamWriteWithoutOptionalColumn(error, writeOptions);
        while ((error || !data) && retryOptions) {
          writeOptions = { ...writeOptions, ...retryOptions };
          ({ data, error } = await update(writeOptions));
          retryOptions = shouldRetryDreamWriteWithoutOptionalColumn(error, writeOptions);
        }

        if (isSingleObjectResultError(error) || (!error && !data)) {
          throw createNotFoundError('Dream not found in Supabase');
        }

        if (error || !data) {
          throw formatError(error, 'Failed to update dream in Supabase');
        }

        const dream = mapRowToDream(data);
        results.push({
          mutationId: mutation.id,
          clientRequestId: mutation.clientRequestId,
          operation: mutation.operation,
          status: 'ack',
          dream,
          remoteId: dream.remoteId,
        });
        continue;
      }

      if (mutation.operation === 'delete') {
        const remoteId = mutation.payload.remoteId ?? mutation.payload.tombstone?.remoteId;
        if (remoteId == null) {
          throw new Error('Missing remote id for Supabase dream delete');
        }

        const { error } = await getClient().from(DREAMS_TABLE).delete().eq('id', remoteId);
        if (error) {
          throw formatError(error, 'Failed to delete dream from Supabase');
        }

        results.push({
          mutationId: mutation.id,
          clientRequestId: mutation.clientRequestId,
          operation: mutation.operation,
          status: 'ack',
          remoteId,
        });
        continue;
      }

      results.push({
        mutationId: mutation.id,
        clientRequestId: mutation.clientRequestId,
        operation: mutation.operation,
        status: 'failed',
        error: 'Malformed mutation payload',
      });
    }

    return results;
  };

  const syncDreamMutationsWithResolvedRemoteIds = async (
    mutations: DreamMutation[],
    executeBatch: (batch: DreamMutation[]) => Promise<SyncMutationResult[]>
  ): Promise<SyncMutationResult[]> => {
    if (!mutations.length) {
      return [];
    }

    const results: SyncMutationResult[] = [];
    const startedFrom = new Map(mutations.map((mutation) => [mutation.id, mutation.baseRevision]));
    const idsByDreamId = new Map<number, number>();
    const idsByClientRequestId = new Map<string, number>();
    const acknowledgedStatesByAlias = new Map<string, AcknowledgedDreamState>();
    const aliasesInBatch = new Set<string>();
    let batch: DreamMutation[] = [];

    const flushBatch = async () => {
      if (!batch.length) {
        return;
      }

      const currentBatch = batch;
      batch = [];
      aliasesInBatch.clear();

      const mutationsById = new Map(currentBatch.map((mutation) => [mutation.id, mutation]));
      const mutationsByReceipt = new Map(currentBatch.map((mutation) => [mutation.clientRequestId, mutation]));
      const batchResults = (await executeBatch(currentBatch)).map((result) => {
        // The server replays the original mutation_id with a durable receipt.
        // A direct migration caller may have restarted under a new local ID.
        const source = mutationsByReceipt.get(result.clientRequestId) ?? mutationsById.get(result.mutationId);
        return preserveAckDreamMemory(source ? { ...result, mutationId: source.id } : result, source);
      });
      results.push(...batchResults);

      batchResults.forEach((result) => {
        const sourceMutation = mutationsById.get(result.mutationId);
        if (!sourceMutation || (result.status !== 'ack' && !result.incompleteAck)) {
          return;
        }

        if (sourceMutation.operation === 'delete') {
          forgetRemoteId(sourceMutation, idsByDreamId, idsByClientRequestId);
          return;
        }

        const remoteId = result.remoteId ?? result.dream?.remoteId ?? result.incompleteAck?.remoteId;
        if (remoteId != null) {
          rememberRemoteId(sourceMutation, remoteId, idsByDreamId, idsByClientRequestId);
        }

        const acknowledgedState: AcknowledgedDreamState = {
          remoteId,
          revisionId: result.dream?.revisionId ?? result.incompleteAck?.revisionId,
          startedFrom: startedFrom.get(sourceMutation.id),
        };
        const aliases = new Set([
          ...getMutationEntityAliases(sourceMutation),
          ...(result.dream
            ? getMutationEntityAliases({
                ...sourceMutation,
                entityKey: buildDreamMutationEntityKey(result.dream),
                payload: { ...sourceMutation.payload, dream: result.dream },
              })
            : []),
        ]);
        aliases.forEach((alias) => acknowledgedStatesByAlias.set(alias, acknowledgedState));
      });
    };

    for (const mutation of mutations) {
      let hydratedMutation = hydrateAcknowledgedDreamState(
        hydrateKnownRemoteId(mutation, idsByDreamId, idsByClientRequestId),
        acknowledgedStatesByAlias
      );
      let mutationAliases = getMutationEntityAliases(hydratedMutation);
      const repeatsEntityInBatch = mutationAliases.some((alias) => aliasesInBatch.has(alias));
      const missingRemoteId =
        hydratedMutation.operation !== 'create' && getMutationRemoteId(hydratedMutation) == null;

      if ((missingRemoteId || repeatsEntityInBatch) && batch.length) {
        await flushBatch();
        hydratedMutation = hydrateAcknowledgedDreamState(
          hydrateKnownRemoteId(mutation, idsByDreamId, idsByClientRequestId),
          acknowledgedStatesByAlias
        );
        mutationAliases = getMutationEntityAliases(hydratedMutation);
      }

      if (hydratedMutation.operation !== 'create' && getMutationRemoteId(hydratedMutation) == null) {
        results.push(createMissingRemoteIdResult(hydratedMutation));
        continue;
      }

      batch.push(hydratedMutation);
      mutationAliases.forEach((alias) => aliasesInBatch.add(alias));
    }

    await flushBatch();

    return results;
  };

  async function syncDreamMutationsInSupabase(
    mutations: DreamMutation[],
    userId?: string,
    options: JournalMutationSyncOptions = {}
  ): Promise<SyncMutationResult[]> {
    return syncDreamMutationsWithResolvedRemoteIds(mutations, async (batch) => {
      if (typeof getClient().rpc !== 'function') {
        return syncDreamMutationsDirectly(batch, userId, options);
      }

      const preparedMutations = await Promise.all(
        batch.map((mutation) => mapMutationToSyncPayload(mutation, userId, options))
      );

      const { data, error } = await getClient().rpc('sync_dream_mutations', {
        mutations: preparedMutations,
      });

      if (isMissingSyncMutationsRpcError(error)) {
        return syncDreamMutationsDirectly(batch, userId, options);
      }

      if (isMissingClientUpdatedAtColumnError(error)) {
        clientUpdatedAtColumnAvailable = false;
        return syncDreamMutationsDirectly(batch, userId, options);
      }

      if (isMissingMemoryColumnError(error)) {
        memoryColumnAvailable = false;
        return syncDreamMutationsDirectly(batch, userId, options);
      }

      if (error) {
        throw formatError(error, 'Failed to sync dream mutations');
      }

      return parseSyncResult(data).map((result) => {
        const index = batch.findIndex((mutation) => mutation.clientRequestId === result.clientRequestId);
        if (result.status !== 'conflict' || index < 0) return result;
        const sent = (preparedMutations[index].payload as { image_url?: string | null }).image_url;
        return sent && sent !== toStoredImageReference(batch[index].payload.dream?.imageUrl)
          ? { ...result, uploadedImageUrl: sent } : result;
      });
    });
  }

  return { syncDreamMutationsInSupabase };
}
