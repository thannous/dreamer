import type { DreamAnalysis, DreamMutation } from '@/apps/dreamer/core/types';

export type SyncMutationResultStatus = 'ack' | 'conflict' | 'failed';

export type SyncMutationResult = {
  mutationId: string;
  clientRequestId: string;
  operation: DreamMutation['operation'];
  status: SyncMutationResultStatus;
  dream?: DreamAnalysis;
  remoteId?: number;
  error?: string;
  /** On a conflict: where this update's picture is already stored, so that sending the edit again does not upload it twice. */
  uploadedImageUrl?: string;
  /** An ACK persisted the legacy fields but omitted notes; its receipt cannot be reused. */
  incompleteAck?: { remoteId: number; revisionId: string };
};
