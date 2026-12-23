import { parsePersonalNotes } from './personalNotes';
import { type DreamTarget, indexDreamTargets, matchesDreamTarget, resolveDreamTarget } from './identity';
/**
 * Pure utility functions for dream data manipulation
 * Extracted from useDreamJournal for reusability and testability
 */

import { getThumbnailUrl } from '@/apps/dreamer/core/dream/images';
import type {
  ChatMessage,
  DreamApproximatePeriod,
  DreamAnalysis,
  DreamMemoryCreatedFrom,
  DreamMemoryMetadata,
  DreamMutation,
  DreamStrongestFragment,
  DreamSyncState,
  DreamType,
  RememberedDreamKind,
  SyncMutationStatus,
} from '@/apps/dreamer/core/types';

/**
 * Sort dreams by ID (timestamp) in descending order (newest first)
 */
export const sortDreams = (list: DreamAnalysis[]): DreamAnalysis[] =>
  [...list].sort((a, b) => b.id - a.id);

/**
 * Generate a unique mutation ID for offline queue
 */
export const generateMutationId = (): string =>
  `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * Generate a simple UUID v4-like string for analysis request idempotence
 */
export const generateUUID = (): string => {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

/**
 * Check if an error is a Supabase "not found" error
 */
export const isNotFoundError = (error: unknown): error is { code: string } =>
  Boolean(
    error &&
      typeof error === 'object' &&
      'code' in (error as Record<string, unknown>) &&
      (error as Record<string, unknown>).code === 'NOT_FOUND'
  );

export const isConflictError = (
  error: unknown
): error is { code: string; message?: string; remoteDream?: DreamAnalysis } =>
  Boolean(
    error &&
      typeof error === 'object' &&
      'code' in (error as Record<string, unknown>) &&
      (error as Record<string, unknown>).code === 'CONFLICT'
  );

/**
 * Normalize dream images - derive thumbnail from imageUrl
 */
export const normalizeDreamImages = (dream: DreamAnalysis): DreamAnalysis => {
  const hasImage = Boolean(dream.imageUrl?.trim());
  // Perf: Skip redundant URL parsing if thumbnail already exists
  const derivedThumbnail = hasImage
    ? (dream.thumbnailUrl || getThumbnailUrl(dream.imageUrl))
    : undefined;

  const newImageGenerationFailed = hasImage ? false : dream.imageGenerationFailed;

  // Perf: Return same object if nothing changes
  // This preserves referential equality for React.memo and FlashList
  if (
    dream.thumbnailUrl === derivedThumbnail &&
    dream.imageGenerationFailed === newImageGenerationFailed
  ) {
    return dream;
  }

  return {
    ...dream,
    thumbnailUrl: derivedThumbnail,
    imageGenerationFailed: newImageGenerationFailed,
  };
};

const REMEMBERED_DREAM_KINDS = new Set<RememberedDreamKind>([
  'old',
  'recurring',
  'nightmare',
  'lucid',
  'meaningful',
  'person',
]);

const DREAM_APPROXIMATE_PERIODS = new Set<DreamApproximatePeriod>([
  'childhood',
  'teen_years',
  'years_ago',
  'months_ago',
  'recent',
  'unknown',
]);

const DREAM_STRONGEST_FRAGMENTS = new Set<DreamStrongestFragment>([
  'place',
  'person',
  'sensation',
  'image',
  'fear',
  'color',
  'other',
]);

const normalizeShortText = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 160) : undefined;
};

/**
 * Sanitizes dream memory metadata loaded from storage or Supabase JSON.
 * Captured dreams with no useful memory data are normalized to undefined.
 */
export function normalizeDreamMemoryMetadata(
  value: DreamMemoryMetadata | Record<string, unknown> | null | undefined
): DreamMemoryMetadata | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }

  const origin = value.origin === 'remembered' ? 'remembered' : undefined;
  const rememberedKind = REMEMBERED_DREAM_KINDS.has(value.rememberedKind as RememberedDreamKind)
    ? (value.rememberedKind as RememberedDreamKind)
    : undefined;
  const approximatePeriod = DREAM_APPROXIMATE_PERIODS.has(value.approximatePeriod as DreamApproximatePeriod)
    ? (value.approximatePeriod as DreamApproximatePeriod)
    : undefined;
  const strongestFragment = DREAM_STRONGEST_FRAGMENTS.has(value.strongestFragment as DreamStrongestFragment)
    ? (value.strongestFragment as DreamStrongestFragment)
    : undefined;
  const createdFrom =
    value.createdFrom === 'onboarding' ||
    value.createdFrom === 'journal' ||
    value.createdFrom === 'profile' ||
    value.createdFrom === 'lucid_trainer'
      ? value.createdFrom
      : undefined;

  const normalized: DreamMemoryMetadata = {
    version: 1,
    ...(origin ? { origin } : {}),
    ...(value.anchorDream === true ? { anchorDream: true } : {}),
    ...(value.dejaVu === true ? { dejaVu: true } : {}),
    ...(value.recurring === true || rememberedKind === 'recurring' ? { recurring: true } : {}),
    ...(rememberedKind ? { rememberedKind } : {}),
    ...(approximatePeriod ? { approximatePeriod } : {}),
    ...(strongestFragment ? { strongestFragment } : {}),
    ...(normalizeShortText(value.lingeringEmotion) ? { lingeringEmotion: normalizeShortText(value.lingeringEmotion) } : {}),
    ...(normalizeShortText(value.recurrenceNote) ? { recurrenceNote: normalizeShortText(value.recurrenceNote) } : {}),
    ...(createdFrom ? { createdFrom } : {}),
    ...(createdFrom === 'onboarding' || (!createdFrom && value.createdFromOnboarding === true)
      ? { createdFromOnboarding: true }
      : {}),
  };

  const hasRememberedSignals =
    normalized.origin === 'remembered' ||
    normalized.anchorDream === true ||
    normalized.dejaVu === true ||
    normalized.recurring === true ||
    Boolean(normalized.rememberedKind || normalized.approximatePeriod || normalized.strongestFragment);

  return hasRememberedSignals ? normalized : undefined;
}

export function areDreamMemoryMetadataEqual(
  left: DreamMemoryMetadata | null | undefined,
  right: DreamMemoryMetadata | null | undefined
): boolean {
  const a = normalizeDreamMemoryMetadata(left);
  const b = normalizeDreamMemoryMetadata(right);
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    (a.version ?? 1) === (b.version ?? 1) &&
    (a.origin ?? null) === (b.origin ?? null) &&
    (a.anchorDream ?? false) === (b.anchorDream ?? false) &&
    (a.dejaVu ?? false) === (b.dejaVu ?? false) &&
    (a.recurring ?? false) === (b.recurring ?? false) &&
    (a.rememberedKind ?? null) === (b.rememberedKind ?? null) &&
    (a.approximatePeriod ?? null) === (b.approximatePeriod ?? null) &&
    (a.strongestFragment ?? null) === (b.strongestFragment ?? null) &&
    (a.lingeringEmotion ?? null) === (b.lingeringEmotion ?? null) &&
    (a.recurrenceNote ?? null) === (b.recurrenceNote ?? null) &&
    (a.createdFrom ?? null) === (b.createdFrom ?? null) &&
    (a.createdFromOnboarding ?? false) === (b.createdFromOnboarding ?? false)
  );
}

export const normalizeDreamMemory = (dream: DreamAnalysis): DreamAnalysis => {
  const memory = normalizeDreamMemoryMetadata(dream.memory);
  if (areDreamMemoryMetadataEqual(dream.memory, memory)) {
    return dream;
  }
  return {
    ...dream,
    memory,
  };
};

export const getDreamSyncState = (dream: DreamAnalysis): DreamSyncState => {
  if (dream.syncState) {
    return dream.syncState;
  }
  return dream.pendingSync ? 'pending' : 'clean';
};

export const setDreamSyncState = (
  dream: DreamAnalysis,
  syncState: DreamSyncState,
  extras: Partial<Pick<DreamAnalysis, 'lastSyncedAt' | 'lastSyncError' | 'conflictRemoteDream'>> = {}
): DreamAnalysis => ({
  ...dream,
  syncState,
  pendingSync: syncState === 'pending' ? true : undefined,
  lastSyncedAt: extras.lastSyncedAt ?? dream.lastSyncedAt,
  lastSyncError: extras.lastSyncError,
  conflictRemoteDream: extras.conflictRemoteDream,
});

const getMutationPayload = (
  mutation: DreamMutation | (Record<string, unknown> & {
    dream?: DreamAnalysis;
    dreamId?: number;
    remoteId?: number;
  })
) => {
  if ('payload' in mutation && mutation.payload && typeof mutation.payload === 'object') {
    return mutation.payload as DreamMutation['payload'];
  }

  return {
    dream: 'dream' in mutation ? (mutation.dream as DreamAnalysis | undefined) : undefined,
    dreamId: 'dreamId' in mutation && typeof mutation.dreamId === 'number' ? mutation.dreamId : undefined,
    remoteId: 'remoteId' in mutation && typeof mutation.remoteId === 'number' ? mutation.remoteId : undefined,
  };
};

const getMutationOperation = (mutation: DreamMutation | Record<string, unknown>): string =>
  ('operation' in mutation && typeof mutation.operation === 'string'
    ? mutation.operation
    : 'type' in mutation && typeof mutation.type === 'string'
      ? mutation.type
      : '');

export const getMutationDream = (mutation: DreamMutation): DreamAnalysis | undefined => {
  const payload = getMutationPayload(mutation);
  return payload.dream ?? payload.tombstone;
};

export const getMutationDreamId = (mutation: DreamMutation): number | undefined => {
  const payload = getMutationPayload(mutation);
  return payload.dream?.id ?? payload.tombstone?.id ?? payload.dreamId;
};

export const getMutationRemoteId = (mutation: DreamMutation): number | undefined => {
  const payload = getMutationPayload(mutation);
  return payload.dream?.remoteId ?? payload.tombstone?.remoteId ?? payload.remoteId;
};

export const getMutationDreamTarget = (mutation: DreamMutation): Exclude<DreamTarget, number> => {
  const payload = getMutationPayload(mutation);
  const dream = payload.dream ?? payload.tombstone;
  return { id: dream?.id ?? payload.dreamId ?? -1, remoteId: getMutationRemoteId(mutation), clientRequestId: dream?.clientRequestId };
};

/** Whether an update was made from the copy (its revision) that an accepted change of the same dream started from. */
export const startedFromCopy = (update: DreamMutation, revision: string | undefined): boolean =>
  update.baseRevision == null || update.baseRevision === revision;

const getMutationSortTime = (mutation: DreamMutation): number =>
  mutation.clientUpdatedAt || mutation.createdAt;

const isMutationActive = (mutation: DreamMutation): boolean =>
  !('status' in mutation) || mutation.status !== 'acked';

const dreamSyncStateFromMutationStatus = (
  status: SyncMutationStatus
): Extract<DreamSyncState, 'pending' | 'failed' | 'conflict'> => {
  switch (status) {
    case 'blocked':
      return 'conflict';
    case 'failed':
      return 'failed';
    default:
      return 'pending';
  }
};

type NormalizedChatMessage = {
  id: string;
  role: ChatMessage['role'];
  text: string;
  createdAt: number | null;
  category: string | null;
};

const normalizeChatMessage = (message: ChatMessage): NormalizedChatMessage => ({
  id: message.id,
  role: message.role,
  text: message.text,
  createdAt: message.createdAt ?? null,
  category: message.meta?.category ?? null,
});

const areChatHistoriesEqual = (a: ChatMessage[], b: ChatMessage[]): boolean => {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    const left = normalizeChatMessage(a[index]);
    const right = normalizeChatMessage(b[index]);
    if (
      left.id !== right.id ||
      left.role !== right.role ||
      left.text !== right.text ||
      left.createdAt !== right.createdAt ||
      left.category !== right.category
    ) {
      return false;
    }
  }
  return true;
};

const DREAM_REMOTE_UPDATE_FIELDS = [
  'transcript',
  'title',
  'interpretation',
  'shareableQuote',
  'symbols',
  'emotions',
  'reflectionQuestions',
  'promptVersion',
  'analysisTranscriptHash',
  'imageUrl',
  'chatHistory',
  'theme',
  'dreamType',
  'memory',
  'isFavorite',
  'imageGenerationFailed',
  'hasPerson',
  'hasAnimal',
  'isAnalyzed',
  'analyzedAt',
  'analysisStatus',
  'analysisRequestId',
  'explorationStartedAt',
] as const satisfies readonly (keyof DreamAnalysis)[];

const DREAM_LOCAL_UPDATE_FIELDS = [
  'captureOriginalTranscript',
  'thumbnailUrl',
  'imageUpdatedAt',
  'imageSource',
  'imageJobId',
  'imageJobStatus',
  'imageJobRequestId',
  'imageJobErrorCode',
  'imageJobErrorMessage',
] as const satisfies readonly (keyof DreamAnalysis)[];

const DREAM_UPDATE_INTENT_FIELDS = [
  ...DREAM_REMOTE_UPDATE_FIELDS,
  ...DREAM_LOCAL_UPDATE_FIELDS,
] as const;

type DreamUpdateIntentField = (typeof DREAM_UPDATE_INTENT_FIELDS)[number];
export type DreamUpdateIntent = Partial<Pick<DreamAnalysis, DreamUpdateIntentField>> & {
  personalNoteChanges?: { id: string; before?: NonNullable<DreamAnalysis['personalNotes']>[number]; after?: NonNullable<DreamAnalysis['personalNotes']>[number] }[];
};

/** The server stores objects as jsonb, which gives their keys back in its own order. */
const withSortedKeys = (_key: string, value: unknown): unknown =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
    : value;

const areDreamUpdateFieldValuesEqual = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) return true;
  if (left == null || right == null) return false;
  if (typeof left !== 'object' || typeof right !== 'object') return false;
  return JSON.stringify(left) === JSON.stringify(right) ||
    JSON.stringify(left, withSortedKeys) === JSON.stringify(right, withSortedKeys);
};

/**
 * Capture the fields one caller meant to change, independently from revision and
 * sync metadata. This lets a delayed write be replayed over a newer dream
 * without restoring unrelated stale values from the caller's snapshot.
 */
export const createDreamUpdateIntent = (
  base: DreamAnalysis,
  requested: DreamAnalysis
): DreamUpdateIntent => {
  const intent: DreamUpdateIntent = {};
  DREAM_UPDATE_INTENT_FIELDS.forEach((field) => {
    if (!areDreamUpdateFieldValuesEqual(base[field], requested[field])) {
      Object.assign(intent, { [field]: requested[field] });
    }
  });
  if (requested.personalNotes !== undefined && !areDreamUpdateFieldValuesEqual(base.personalNotes, requested.personalNotes)) {
    const before = new Map((base.personalNotes ?? []).map(note => [note.id, note]));
    const after = new Map(requested.personalNotes.map(note => [note.id, note]));
    intent.personalNoteChanges = [...new Set([...before.keys(), ...after.keys()])]
      .filter(id => !areDreamUpdateFieldValuesEqual(before.get(id), after.get(id)))
      .map(id => ({ id, before: before.get(id), after: after.get(id) }));
  }
  return intent;
};

/** `force` writes a note over the version it finds, whatever changed it: the person chose theirs. */
export const applyDreamUpdateIntent = (
  latest: DreamAnalysis,
  intent: DreamUpdateIntent,
  { force = false }: { force?: boolean } = {}
): DreamAnalysis => {
  const { personalNoteChanges, ...fields } = intent;
  if (!personalNoteChanges) return { ...latest, ...fields };
  const notes = new Map((latest.personalNotes ?? []).map(note => [note.id, note]));
  for (const change of personalNoteChanges) {
    const current = notes.get(change.id);
    if (!force && !areDreamUpdateFieldValuesEqual(current, change.before) && !areDreamUpdateFieldValuesEqual(current, change.after)) {
      throw new Error('Personal note changed while editing');
    }
    if (change.after) notes.set(change.id, change.after);
    else notes.delete(change.id);
  }
  return { ...latest, ...fields, personalNotes: parsePersonalNotes([...notes.values()].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))) };
};

/**
 * Merge newly resolved server identity onto the latest local dream.
 * User-edit intent never includes these fields, so they must be applied
 * separately. Existing identity on latest wins so a stale caller snapshot
 * cannot rewind a rebase. Local `id` stays put: it is the route/list key,
 * while Supabase identity is `remoteId` plus the acknowledged revision.
 */
export const mergeAuthoritativeDreamIdentity = (
  latest: DreamAnalysis,
  requested: DreamAnalysis
): DreamAnalysis => ({
  ...latest,
  remoteId: latest.remoteId ?? requested.remoteId,
  revisionId: latest.revisionId ?? requested.revisionId,
  updatedAt: latest.updatedAt ?? requested.updatedAt,
  clientRequestId: latest.clientRequestId ?? requested.clientRequestId,
});

type DreamRemoteComparable = {
  transcript: string;
  title: string;
  interpretation: string;
  shareableQuote: string;
  imageUrl: string | null;
  chatHistory: ChatMessage[];
  theme: string | null;
  dreamType: string;
  isFavorite: boolean;
  imageGenerationFailed: boolean;
  hasPerson: boolean | null | undefined;
  hasAnimal: boolean | null | undefined;
  isAnalyzed: boolean;
  analyzedAt: number | null;
  analysisStatus: string;
  analysisRequestId: string | null;
  explorationStartedAt: number | null;
  clientRequestId: string | null;
  memory: DreamMemoryMetadata | undefined;
  personalNotes: DreamAnalysis['personalNotes'];
  analysisTranscriptHash: string | null;
  symbols: DreamAnalysis['symbols'];
  emotions: DreamAnalysis['emotions'];
  reflectionQuestions: DreamAnalysis['reflectionQuestions'];
  promptVersion: string | null;
};

const toRemoteComparable = (dream: DreamAnalysis): DreamRemoteComparable => {
  const hasImage = Boolean(dream.imageUrl?.trim());
  return {
    transcript: dream.transcript ?? '',
    title: dream.title ?? '',
    interpretation: dream.interpretation ?? '',
    shareableQuote: dream.shareableQuote ?? '',
    imageUrl: dream.imageUrl?.trim() ? dream.imageUrl : null,
    chatHistory: Array.isArray(dream.chatHistory) ? dream.chatHistory : [],
    theme: dream.theme ?? null,
    dreamType: dream.dreamType ?? 'Symbolic Dream',
    isFavorite: dream.isFavorite ?? false,
    imageGenerationFailed: hasImage ? false : dream.imageGenerationFailed ?? false,
    hasPerson: dream.hasPerson,
    hasAnimal: dream.hasAnimal,
    isAnalyzed: dream.isAnalyzed ?? false,
    analyzedAt: dream.analyzedAt ?? null,
    analysisStatus: dream.analysisStatus ?? 'none',
    analysisRequestId: dream.analysisRequestId ?? null,
    explorationStartedAt: dream.explorationStartedAt ?? null,
    clientRequestId: dream.clientRequestId ?? null,
    memory: normalizeDreamMemoryMetadata(dream.memory),
    personalNotes: dream.personalNotes,
    analysisTranscriptHash: dream.analysisTranscriptHash ?? null,
    symbols: dream.symbols,
    emotions: dream.emotions,
    reflectionQuestions: dream.reflectionQuestions,
    promptVersion: dream.promptVersion ?? null,
  };
};

/**
 * A rebase is a conflict only when the latest value differs from both the
 * base value and the intended value. If latest already equals the intended
 * value, the intent is satisfied. Values are compared as the server stores
 * them: a favourite never set on the phone is `false` there.
 */
export const hasDreamUpdateIntentConflict = (
  base: DreamAnalysis,
  latest: DreamAnalysis,
  intent: DreamUpdateIntent
): boolean => {
  if (intent.personalNoteChanges?.some(change => {
    const current = latest.personalNotes?.find(note => note.id === change.id);
    return !areDreamUpdateFieldValuesEqual(current, change.before) && !areDreamUpdateFieldValuesEqual(current, change.after);
  })) return true;
  const [before, current, wanted] = [base, latest, { ...base, ...intent }].map(toRemoteComparable);
  // A new request for an analysis replaces a failed one, whoever made it.
  const replacesFailure = wanted.analysisStatus === 'pending' && !['pending', 'done'].includes(current.analysisStatus);
  return DREAM_REMOTE_UPDATE_FIELDS.some(
    (field) =>
      Object.prototype.hasOwnProperty.call(intent, field) &&
      !(replacesFailure && (field === 'analysisStatus' || field === 'analysisRequestId')) &&
      !areDreamUpdateFieldValuesEqual(before[field], current[field]) &&
      !areDreamUpdateFieldValuesEqual(wanted[field], current[field])
  );
};

/**
 * The part of a change that still holds on a newer row. The server decides which analysis runs and
 * how it ended, and nothing the person wrote depends on it: what the phone believed of an analysis
 * gives way to the reading or the request that came meanwhile. A change that brings its own reading
 * is not concerned.
 */
export const settleAnalysisState = (
  base: DreamAnalysis,
  latest: DreamAnalysis,
  intent: DreamUpdateIntent
): DreamUpdateIntent => {
  if ('interpretation' in intent) return intent;
  const { analysisStatus: _status, analysisRequestId: _request, ...writing } = intent;
  const state = Object.fromEntries(Object.entries(intent).filter(([field]) => !(field in writing)));
  return hasDreamUpdateIntentConflict(base, latest, state) ? writing : intent;
};

/** What a queued edit changed, when the queue kept it: the dream before it, and the change alone. */
export const getQueuedEdit = (mutation: DreamMutation): { base: DreamAnalysis; intent: DreamUpdateIntent } | null => {
  const dream = getMutationDream(mutation);
  if (getMutationOperation(mutation) !== 'update' || !mutation.before || !dream) return null;
  const before = Object.fromEntries(Object.entries(mutation.before).map(([field, value]) => [field, value ?? undefined]));
  const base: DreamAnalysis = { ...dream, ...before };
  return { base, intent: createDreamUpdateIntent(base, dream) };
};

/** The longer of two conversations when it continues the other one: a conversation only grows. */
export const continuedConversation = (a: ChatMessage[], b: ChatMessage[]): ChatMessage[] | undefined => {
  const [shorter, longer] = b.length > a.length ? [a, b] : [b, a];
  return shorter.every((message, index) => message.id === longer[index].id) ? longer : undefined;
};

/**
 * Whether two copies of a dream hold the same writing: its story, title, notes and memory details.
 * A deletion made on one holds for the other, whatever its conversation, analysis or painting became.
 */
export const hasSameWriting = (a: DreamAnalysis, b: DreamAnalysis): boolean => {
  const [left, right] = [a, b].map(toRemoteComparable);
  return areDreamUpdateFieldValuesEqual(left.personalNotes ?? [], right.personalNotes ?? []) &&
    (['transcript', 'title', 'memory'] as const).every((field) => areDreamUpdateFieldValuesEqual(left[field], right[field]));
};

/**
 * Compares whether two dreams would produce the same Supabase row payload.
 * Useful to avoid sending unnecessary PATCH updates.
 */
export const areDreamsEqualForRemoteSync = (a: DreamAnalysis, b: DreamAnalysis): boolean => {
  if (a === b) return true;
  const left = toRemoteComparable(a);
  const right = toRemoteComparable(b);

  if (
    left.transcript !== right.transcript ||
    left.title !== right.title ||
    left.interpretation !== right.interpretation ||
    left.shareableQuote !== right.shareableQuote ||
    left.imageUrl !== right.imageUrl ||
    left.theme !== right.theme ||
    left.dreamType !== right.dreamType ||
    left.isFavorite !== right.isFavorite ||
    left.imageGenerationFailed !== right.imageGenerationFailed ||
    left.hasPerson !== right.hasPerson ||
    left.hasAnimal !== right.hasAnimal ||
    left.isAnalyzed !== right.isAnalyzed ||
    left.analyzedAt !== right.analyzedAt ||
    left.analysisStatus !== right.analysisStatus ||
    left.analysisRequestId !== right.analysisRequestId ||
    left.explorationStartedAt !== right.explorationStartedAt ||
    left.clientRequestId !== right.clientRequestId ||
    !areDreamMemoryMetadataEqual(left.memory, right.memory) ||
    !areDreamUpdateFieldValuesEqual(left.personalNotes, right.personalNotes) ||
    left.analysisTranscriptHash !== right.analysisTranscriptHash ||
    !areDreamUpdateFieldValuesEqual(left.symbols, right.symbols) ||
    !areDreamUpdateFieldValuesEqual(left.emotions, right.emotions) ||
    !areDreamUpdateFieldValuesEqual(left.reflectionQuestions, right.reflectionQuestions) ||
    left.promptVersion !== right.promptVersion
  ) {
    return false;
  }

  return areChatHistoriesEqual(left.chatHistory, right.chatHistory);
};

/**
 * Compares whether two dreams represent the same local app state after normalization.
 * If true, callers can safely skip both local persistence and remote sync.
 */
export const areDreamsEqualForLocalState = (a: DreamAnalysis, b: DreamAnalysis): boolean => {
  if (a === b) return true;
  const left = normalizeDreamImages(a);
  const right = normalizeDreamImages(b);

  if (left.id !== right.id) return false;
  if ((left.remoteId ?? null) !== (right.remoteId ?? null)) return false;
  if ((left.clientRequestId ?? null) !== (right.clientRequestId ?? null)) return false;
  if (!areDreamUpdateFieldValuesEqual(left.migrationRecovery, right.migrationRecovery)) return false;
  if (left.transcript !== right.transcript) return false;
  if (left.title !== right.title) return false;
  if (left.interpretation !== right.interpretation) return false;
  if (left.shareableQuote !== right.shareableQuote) return false;
  if (left.imageUrl !== right.imageUrl) return false;
  if ((left.thumbnailUrl ?? null) !== (right.thumbnailUrl ?? null)) return false;
  if ((left.imageUpdatedAt ?? null) !== (right.imageUpdatedAt ?? null)) return false;
  if ((left.imageSource ?? null) !== (right.imageSource ?? null)) return false;
  if ((left.theme ?? null) !== (right.theme ?? null)) return false;
  if (left.dreamType !== right.dreamType) return false;
  if ((left.isFavorite ?? false) !== (right.isFavorite ?? false)) return false;
  if ((left.imageGenerationFailed ?? false) !== (right.imageGenerationFailed ?? false)) return false;
  if (left.hasPerson !== right.hasPerson) return false;
  if (left.hasAnimal !== right.hasAnimal) return false;
  if (getDreamSyncState(left) !== getDreamSyncState(right)) return false;
  if ((left.lastSyncedAt ?? null) !== (right.lastSyncedAt ?? null)) return false;
  if ((left.lastSyncError ?? null) !== (right.lastSyncError ?? null)) return false;
  if ((left.revisionId ?? null) !== (right.revisionId ?? null)) return false;
  if ((left.updatedAt ?? null) !== (right.updatedAt ?? null)) return false;
  if ((left.clientUpdatedAt ?? null) !== (right.clientUpdatedAt ?? null)) return false;
  if ((left.pendingSync ?? false) !== (right.pendingSync ?? false)) return false;
  if ((left.isAnalyzed ?? false) !== (right.isAnalyzed ?? false)) return false;
  if ((left.analyzedAt ?? null) !== (right.analyzedAt ?? null)) return false;
  if ((left.analysisStatus ?? 'none') !== (right.analysisStatus ?? 'none')) return false;
  if ((left.analysisRequestId ?? null) !== (right.analysisRequestId ?? null)) return false;
  if ((left.explorationStartedAt ?? null) !== (right.explorationStartedAt ?? null)) return false;
  if (!areDreamUpdateFieldValuesEqual(left.symbols, right.symbols)) return false;
  if (!areDreamUpdateFieldValuesEqual(left.emotions, right.emotions)) return false;
  if (!areDreamUpdateFieldValuesEqual(left.reflectionQuestions, right.reflectionQuestions)) return false;
  if ((left.promptVersion ?? null) !== (right.promptVersion ?? null)) return false;
  if (left.captureOriginalTranscript !== right.captureOriginalTranscript) return false;
  if ((left.analysisIllustrationJobId ?? null) !== (right.analysisIllustrationJobId ?? null)) return false;
  if ((left.imageJobId ?? null) !== (right.imageJobId ?? null)) return false;
  if ((left.imageJobStatus ?? null) !== (right.imageJobStatus ?? null)) return false;
  if ((left.imageJobRequestId ?? null) !== (right.imageJobRequestId ?? null)) return false;
  if ((left.imageJobErrorCode ?? null) !== (right.imageJobErrorCode ?? null)) return false;
  if ((left.imageJobErrorMessage ?? null) !== (right.imageJobErrorMessage ?? null)) return false;
  if (!areDreamMemoryMetadataEqual(left.memory, right.memory)) return false;
  if (!areDreamUpdateFieldValuesEqual(left.personalNotes, right.personalNotes)) return false;
  if ((left.analysisTranscriptHash ?? null) !== (right.analysisTranscriptHash ?? null)) return false;

  const leftChat = Array.isArray(left.chatHistory) ? left.chatHistory : [];
  const rightChat = Array.isArray(right.chatHistory) ? right.chatHistory : [];
  return areChatHistoriesEqual(leftChat, rightChat);
};

/**
 * Normalize a list of dreams
 */
export const normalizeDreamList = (list: DreamAnalysis[]): DreamAnalysis[] => {
  let normalized: DreamAnalysis[] | undefined;
  for (let i = 0; i < list.length; i++) {
    const dream = list[i];
    const next = normalizeDreamMemory(normalizeDreamImages(dream));
    if (next !== dream) {
      normalized ??= list.slice();
      normalized[i] = next;
    }
  }
  return normalized ?? list;
};

/**
 * Upsert a dream into a list (insert or update by id/remoteId)
 */
export const upsertDream = (list: DreamAnalysis[], dream: DreamAnalysis): DreamAnalysis[] => {
  const index = list.findIndex((entry) => matchesDreamTarget(entry, dream));
  if (index === -1) {
    // Let the engine allocate the final length up front on a capture.
    return [dream].concat(list);
  }
  const next = [...list];
  next[index] = dream;
  return next;
};

/**
 * Remove a dream from a list by id and/or remoteId
 */
export const removeDream = (
  list: DreamAnalysis[],
  target: DreamTarget,
  remoteId?: number
): DreamAnalysis[] => {
  const selected = resolveDreamTarget(list, remoteId != null
    ? { id: typeof target === 'number' ? target : target.id, remoteId }
    : target);
  return selected ? list.filter((entry) => !matchesDreamTarget(entry, selected)) : list;
};

/**
 * Check if there are pending mutations for a specific dream
 */
export const hasPendingMutationsForDream = (
  mutations: DreamMutation[],
  target: DreamTarget
): boolean =>
  mutations.some((mutation) => isMutationActive(mutation) && matchesDreamTarget(getMutationDreamTarget(mutation), target));

/**
 * A refused edit can wait for days: only what it changed goes over the newer row, so the
 * conversation or the reading the dream received since stays on screen, as keeping this
 * phone's version would leave it. It keeps its own revision, for the next edit to be refused with it.
 */
export const showRefusedEdit = (mutation: DreamMutation, latest: DreamAnalysis): DreamAnalysis => {
  const dream = getMutationDream(mutation) ?? latest;
  const edit = getQueuedEdit(mutation);
  if (!edit) return dream;
  try {
    return {
      ...applyDreamUpdateIntent(latest, settleAnalysisState(edit.base, latest, edit.intent), { force: true }),
      id: dream.id, clientRequestId: dream.clientRequestId, remoteId: dream.remoteId ?? latest.remoteId,
      revisionId: dream.revisionId, updatedAt: dream.updatedAt,
      // The queue replays the edits by this time: the next one must not go before the refused one.
      clientUpdatedAt: Math.max(latest.clientUpdatedAt ?? 0, dream.clientUpdatedAt ?? 0),
    };
  } catch {
    return dream; // Together, the notes of both sides exceed what a dream can hold.
  }
};

/**
 * Apply pending mutations to a source list of dreams
 * Returns the result sorted by id descending
 */
export const applyPendingMutations = (
  source: DreamAnalysis[],
  mutations: DreamMutation[]
): DreamAnalysis[] => {
  if (!mutations.length) return sortDreams(source);
  const ordered = mutations.filter(isMutationActive)
    .sort((a, b) => getMutationSortTime(a) - getMutationSortTime(b));
  // Own one working array. Most replays contain one or two mutations, but a
  // backlog of edits can reuse the same receipt and pending-capture positions.
  let next = source.slice();
  let lookup: ReturnType<typeof indexDreamTargets> | undefined;
  let stableEdits = 0;
  for (const mutation of ordered) {
    const dream = getMutationDream(mutation);
    const operation = getMutationOperation(mutation);
    const keepDeleted = operation === 'delete' &&
      (mutation.status === 'failed' || mutation.status === 'blocked') && getMutationRemoteId(mutation) != null;
    if (operation === 'delete' && !keepDeleted) {
      const remaining = removeDream(next, getMutationDreamTarget(mutation), getMutationPayload(mutation).remoteId ?? dream?.remoteId);
      if (remaining !== next) {
        next = remaining;
        lookup = undefined;
        stableEdits = 0;
      }
    } else if (dream && (operation === 'create' || operation === 'update' || keepDeleted)) {
      if (!lookup && stableEdits >= 4) lookup = indexDreamTargets(next);
      const position = lookup ? lookup(dream) : next.findIndex(row => matchesDreamTarget(row, dream));
      const previous = next[position];
      const shown = mutation.status === 'blocked' && previous ? showRefusedEdit(mutation, previous) : dream;
      const edit = setDreamSyncState(shown, dreamSyncStateFromMutationStatus(mutation.status), {
        lastSyncError: mutation.lastError,
      });
      if (position === -1) next.unshift(edit);
      else next[position] = edit;
      if (previous && previous.remoteId === edit.remoteId && previous.clientRequestId === edit.clientRequestId
        && previous.id === edit.id) {
        stableEdits++;
      } else {
        lookup = undefined;
        stableEdits = 0;
      }
    }
  }
  return next.sort((a, b) => b.id - a.id);
};

export const clearDreamConflict = (dream: DreamAnalysis): DreamAnalysis =>
  setDreamSyncState(dream, 'clean', {
    lastSyncedAt: dream.lastSyncedAt,
    lastSyncError: undefined,
    conflictRemoteDream: undefined,
  });

export const buildDreamMutationEntityKey = (dream: DreamAnalysis): string => {
  if (dream.remoteId != null) {
    return `remote:${dream.remoteId}`;
  }
  if (dream.clientRequestId) {
    return `client:${dream.clientRequestId}`;
  }
  return `local:${dream.id}`;
};

export const createDreamMutation = (
  mutation: Omit<DreamMutation, 'version'>
): DreamMutation => ({
  version: 1,
  ...mutation,
});

export const migrateLegacyDreamMutation = (
  legacy: Record<string, unknown>,
  userScope: string
): DreamMutation | null => {
  if (
    typeof legacy !== 'object' ||
    legacy === null ||
    !('type' in legacy) ||
    !('id' in legacy) ||
    !('createdAt' in legacy)
  ) {
    return null;
  }

  const operation = legacy.type;
  if (operation !== 'create' && operation !== 'update' && operation !== 'delete') {
    return null;
  }

  const dream = 'dream' in legacy ? (legacy.dream as DreamAnalysis | undefined) : undefined;
  const dreamId = typeof legacy.dreamId === 'number' ? legacy.dreamId : dream?.id;
  const remoteId = typeof legacy.remoteId === 'number' ? legacy.remoteId : dream?.remoteId;
  const createdAt = typeof legacy.createdAt === 'number' ? legacy.createdAt : Date.now();
  const clientRequestId =
    typeof legacy.clientRequestId === 'string'
      ? legacy.clientRequestId
      : dream?.clientRequestId ?? generateUUID();

  return createDreamMutation({
    id: String(legacy.id),
    userScope,
    entityType: 'dream',
    entityKey: dream
      ? buildDreamMutationEntityKey(dream)
      : remoteId != null
        ? `remote:${remoteId}`
        : `local:${dreamId ?? String(legacy.id)}`,
    operation,
    clientRequestId,
    baseRevision: dream?.revisionId,
    clientUpdatedAt: dream?.clientUpdatedAt ?? createdAt,
    payload:
      operation === 'delete'
        ? {
            dreamId,
            remoteId,
          }
        : {
            dream,
          },
    status: 'pending',
    retryCount: 0,
    createdAt,
  });
};

/**
 * Type for dream list updater - either a new list or a function
 */
export type DreamListUpdater = DreamAnalysis[] | ((list: DreamAnalysis[]) => DreamAnalysis[]);

/** A change written on a dream as it is when the write happens, not on the copy its author last read. */
export type DreamChange = (current: DreamAnalysis) => DreamAnalysis;

/**
 * Resolve an updater to a concrete list
 */
export const resolveDreamListUpdater = (
  updater: DreamListUpdater,
  current: DreamAnalysis[]
): DreamAnalysis[] => (typeof updater === 'function' ? updater(current) : updater);

const DRAFT_TITLE_LENGTH = 64;

/** Leave the pen at a whole word when the opening line outgrows the seal. */
export function deriveDraftTitle(
  transcript: string,
  defaultTitle: string,
  maxTitleLength = DRAFT_TITLE_LENGTH
): string {
  const trimmed = transcript.trim();
  if (!trimmed) {
    return defaultTitle;
  }

  const firstLine = trimmed.split('\n')[0]?.trim() ?? '';
  if (!firstLine) {
    return defaultTitle;
  }

  if (firstLine.length <= maxTitleLength) return firstLine;
  // An unspaced name can still cross the limit in the middle of an emoji.
  const end = (firstLine.codePointAt(maxTitleLength - 1) ?? 0) > 0xffff ? maxTitleLength - 1 : maxTitleLength;
  const prefix = firstLine.slice(0, end);
  const words = /\s/u.test(firstLine[maxTitleLength]) ? prefix : prefix.replace(/\s+\S*$/u, '');
  return `${words.trimEnd()}…`;
}

/** Older journals used a fixed cut. Keep their pending categorization recoverable. */
export function isDraftTitle(title: string | undefined, transcript: string): boolean {
  if (title === deriveDraftTitle(transcript, '')) return true;
  const firstLine = transcript.trim().split('\n', 1)[0].trim();
  return firstLine.length > DRAFT_TITLE_LENGTH && title === `${firstLine.slice(0, DRAFT_TITLE_LENGTH)}…`;
}

type BuildDraftDreamOptions = {
  defaultTitle: string;
  maxTitleLength?: number;
  now?: () => number;
};

const dreamTypeForRememberedKind = (kind: RememberedDreamKind): DreamType => {
  switch (kind) {
    case 'recurring':
      return 'Recurring Dream';
    case 'nightmare':
      return 'Nightmare';
    case 'lucid':
      return 'Lucid Dream';
    default:
      return 'Symbolic Dream';
  }
};

/**
 * Build a local draft dream object from a transcript.
 * Pure and reusable across screens/hooks.
 */
export function buildDraftDream(
  transcript: string,
  options: BuildDraftDreamOptions
): DreamAnalysis {
  const trimmed = transcript.trim();
  const now = options.now ?? Date.now;
  const title = deriveDraftTitle(trimmed, options.defaultTitle, options.maxTitleLength);

  return {
    id: now(),
    clientUpdatedAt: now(),
    transcript: trimmed,
    title,
    interpretation: '',
    shareableQuote: '',
    theme: undefined,
    dreamType: 'Symbolic Dream',
    imageUrl: '',
    thumbnailUrl: undefined,
    chatHistory: [],
    isFavorite: false,
    // Stable idempotency key so offline retries don't duplicate on reconnect
    clientRequestId: generateUUID(),
    imageGenerationFailed: false,
    syncState: 'clean',
    lastSyncError: undefined,
    isAnalyzed: false,
    analysisStatus: 'none',
  };
}

export type BuildRememberedDreamOptions = BuildDraftDreamOptions & {
  rememberedKind: RememberedDreamKind;
  approximatePeriod?: DreamApproximatePeriod;
  strongestFragment?: DreamStrongestFragment;
  lingeringEmotion?: string;
  recurrenceNote?: string;
  createdFrom?: DreamMemoryCreatedFrom;
  createdFromOnboarding?: boolean;
};

/**
 * Builds a first-class dream from a remembered, old, recurring, or anchor dream.
 * It remains a normal DreamAnalysis so journal, analysis, quota and sync flows
 * keep working while the app can distinguish its origin.
 */
export function buildRememberedDream(
  transcript: string,
  options: BuildRememberedDreamOptions
): DreamAnalysis {
  const draft = buildDraftDream(transcript, options);
  const createdFrom = options.createdFrom ?? (options.createdFromOnboarding ? 'onboarding' : 'journal');
  const memory = normalizeDreamMemoryMetadata({
    origin: 'remembered',
    anchorDream: true,
    dejaVu: true,
    recurring: options.rememberedKind === 'recurring',
    rememberedKind: options.rememberedKind,
    approximatePeriod: options.approximatePeriod,
    strongestFragment: options.strongestFragment,
    lingeringEmotion: options.lingeringEmotion,
    recurrenceNote: options.recurrenceNote,
    createdFrom,
    createdFromOnboarding: createdFrom === 'onboarding',
  });

  return {
    ...draft,
    dreamType: dreamTypeForRememberedKind(options.rememberedKind),
    memory,
  };
}
