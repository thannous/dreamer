import { createJournalRepository } from './repository';
import { createJournalMutationTransport, type JournalMutationSyncOptions } from './mutationTransport';
import { IncompleteJournalAckError, type CodedError } from '@/apps/dreamer/features/journal/remote/errors';
import { createJournalMediaUploadService } from '../media/mediaUpload';
import { prepareImage } from '../media/nativeImageAdapter';
import { invalidateDreamMedia } from '@/apps/dreamer/features/journal/media/dreamMediaService';

import {
  buildDreamMutationEntityKey,
  createDreamMutation,
  generateUUID,
} from '@/apps/dreamer/core/dream/utils';
import { isSupabaseConfigured, supabase } from '@/shared/network/supabase';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

export type { SyncMutationResult, SyncMutationResultStatus } from '@/apps/dreamer/features/journal/sync/contracts';

const { ensureRemoteImage } = createJournalMediaUploadService({
  getClient: () => supabase,
  isConfigured: () => isSupabaseConfigured,
  invalidateDreamMedia,
  prepareImage,
});

type ConflictError = CodedError & { remoteDream?: DreamAnalysis };

const createNotFoundError = (message: string): CodedError => {
  const error = new Error(message) as CodedError;
  error.code = 'NOT_FOUND';
  return error;
};

const createConflictError = (message: string, remoteDream?: DreamAnalysis): ConflictError => {
  const error = new Error(message) as ConflictError;
  error.code = 'CONFLICT';
  error.remoteDream = remoteDream;
  return error;
};

const { syncDreamMutationsInSupabase } = createJournalMutationTransport({
  getClient: () => supabase,
  ensureRemoteImage,
});
export { syncDreamMutationsInSupabase };

const journalRepository = createJournalRepository({ getClient: () => supabase });
export const { fetchDreamListPage, fetchDreamFullPage, iterateDreamPages, fetchDreamsFromSupabase, fetchDreamFromSupabase, fetchDreamByClientRequestId } = journalRepository;

export async function createDreamInSupabase(dream: DreamAnalysis, userId: string): Promise<DreamAnalysis> {
  const withRequestId = dream.clientRequestId
    ? dream
    : { ...dream, clientRequestId: generateUUID() };
  const recovery = dream.migrationRecovery;
  if (recovery && recovery.userId !== userId) throw new Error('Dream migration belongs to another account');
  const pendingDream = recovery
    ? { ...withRequestId, remoteId: recovery.remoteId, revisionId: recovery.revisionId } : withRequestId;
  const [result] = await syncDreamMutationsInSupabase([
    createDreamMutation({
      id: recovery?.mutationId ?? generateUUID(),
      userScope: `user:${userId}`,
      entityType: 'dream',
      entityKey: buildDreamMutationEntityKey(pendingDream),
      operation: recovery ? 'update' : 'create',
      clientRequestId: recovery?.receiptId ?? withRequestId.clientRequestId!,
      baseRevision: recovery?.revisionId,
      clientUpdatedAt: withRequestId.clientUpdatedAt ?? Date.now(),
      payload: { dream: pendingDream },
      status: 'pending',
      retryCount: 0,
      createdAt: Date.now(),
    }),
  ], userId);

  if (!result) {
    throw new Error('Failed to create dream in Supabase');
  }
  if (result.status === 'conflict') {
    throw createConflictError(result.error ?? 'Dream create conflict', result.dream);
  }
  if (!recovery && result.status === 'ack' && !result.dream && result.remoteId != null) {
    // The server created this dream earlier, then erased its copy with the dream.
    throw createNotFoundError('Dream deleted since its creation');
  }
  if (result.status === 'failed' || !result.dream) {
    if (result.incompleteAck) {
      throw new IncompleteJournalAckError(result.error ?? 'Incomplete dream acknowledgement', result.incompleteAck, {
        ...result.incompleteAck, userId, mutationId: generateUUID(), receiptId: generateUUID(),
      });
    }
    throw new Error(result.error ?? 'Failed to create dream in Supabase');
  }
  if (recovery && (recovery.localChanges || (withRequestId.personalNotes !== undefined &&
    JSON.stringify(withRequestId.personalNotes) !== JSON.stringify(result.dream.personalNotes))) &&
    result.dream.remoteId != null && result.dream.revisionId) {
    // A cached receipt may acknowledge an earlier local draft after a lost
    // response. Keep the newer writing and advance only from that known receipt.
    const identity = { remoteId: result.dream.remoteId, revisionId: result.dream.revisionId };
    throw new IncompleteJournalAckError('Guest dream changed during migration', identity, {
      ...identity, userId, mutationId: generateUUID(), receiptId: generateUUID(),
    });
  }
  return result.dream;
}

/** The server answers a `clientRequestId` it already knows with what it did then, without writing again. */
export async function updateDreamInSupabase(
  dream: DreamAnalysis,
  { clientRequestId = generateUUID(), ...options }: JournalMutationSyncOptions & { clientRequestId?: string } = {}
): Promise<DreamAnalysis> {
  if (!dream.remoteId) {
    throw new Error('Missing remote id for Supabase dream update');
  }
  const [result] = await syncDreamMutationsInSupabase([
    createDreamMutation({
      id: generateUUID(),
      userScope: 'user:active',
      entityType: 'dream',
      entityKey: buildDreamMutationEntityKey(dream),
      operation: 'update',
      clientRequestId,
      baseRevision: dream.revisionId,
      clientUpdatedAt: dream.clientUpdatedAt ?? Date.now(),
      payload: { dream },
      status: 'pending',
      retryCount: 0,
      createdAt: Date.now(),
    }),
  ], undefined, options);

  if (!result) {
    throw new Error('Failed to update dream in Supabase');
  }
  if (result.status === 'conflict') {
    throw createConflictError(result.error ?? 'Dream update conflict', result.dream);
  }
  if (result.status === 'failed') {
    if (result.incompleteAck) {
      throw new IncompleteJournalAckError(result.error ?? 'Incomplete dream acknowledgement', result.incompleteAck);
    }
    if (result.error?.toLowerCase().includes('not found')) {
      throw createNotFoundError(result.error);
    }
    throw new Error(result.error ?? 'Failed to update dream in Supabase');
  }
  if (!result.dream) {
    throw new Error('Failed to update dream in Supabase');
  }
  return result.dream;
}

export async function deleteDreamFromSupabase(remoteId: number, baseRevision?: string,
  receipt?: { mutationId: string; receiptId: string; userId: string }): Promise<void> {
  const [result] = await syncDreamMutationsInSupabase([
    createDreamMutation({
      id: receipt?.mutationId ?? generateUUID(),
      userScope: receipt ? `user:${receipt.userId}` : 'user:active',
      entityType: 'dream',
      entityKey: `remote:${remoteId}`,
      operation: 'delete',
      clientRequestId: receipt?.receiptId ?? generateUUID(),
      baseRevision,
      clientUpdatedAt: Date.now(),
      payload: { remoteId },
      status: 'pending',
      retryCount: 0,
      createdAt: Date.now(),
    }),
  ], receipt?.userId);

  if (!result) {
    throw new Error('Failed to delete dream from Supabase');
  }
  if (result.status === 'conflict') {
    throw createConflictError(result.error ?? 'Dream delete conflict', result.dream);
  }
  if (result.status === 'failed') {
    throw new Error(result.error ?? 'Failed to delete dream from Supabase');
  }
}
