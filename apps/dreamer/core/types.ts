import type { RitualId } from '@/apps/dreamer/features/ritual/rituals';
import type { AccountScope } from '@/shared/auth/accountScope';
import type { SubscriptionTier } from '@/shared/subscription/types';

export type DreamChatCategory = 'symbols' | 'emotions' | 'growth' | 'general';

export interface ChatMessagePart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  thoughtSummary?: ({ type: 'text'; text: string } | { type: 'image'; data: string; mime_type: string })[];
  inlineData?: {
    data: string;
    mimeType: string;
  };
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  parts?: ChatMessagePart[];
  createdAt?: number;
  meta?: {
    category?: DreamChatCategory;
    exploration360Synthesis?: boolean;
    isError?: boolean;
    retry?: {
      messageText: string;
      displayText?: string;
      /** Exact composer input; absent for generated category/synthesis requests. */
      userText?: string;
      clientRequestId?: string;
    };
  };
}

/**
 * Analysis status for tracking async operations and offline queue
 */
export type AnalysisStatus = 'none' | 'pending' | 'done' | 'failed';

export type ImageJobStatus = 'queued' | 'running';

export type DreamSyncState = 'clean' | 'pending' | 'failed' | 'conflict';

export type SyncMutationStatus = 'pending' | 'sending' | 'acked' | 'failed' | 'blocked';

export type SyncMutationOperation = 'create' | 'update' | 'delete';

/**
 * Canonical dream type categories used in the app.
 * The AI/backend should always return one of these values.
 */
export type DreamType = 'Lucid Dream' | 'Recurring Dream' | 'Nightmare' | 'Symbolic Dream' | 'Everyday Dream' | 'Fantastical Dream' | 'Unknown';

/**
 * Canonical dream visual/emotional themes.
 */
export type DreamTheme = 'surreal' | 'mystical' | 'calm' | 'noir' | 'luminous' | 'nostalgic';

export interface DreamCategorization {
  title: string;
  theme: DreamTheme;
  dreamType: DreamType;
  hasPerson?: boolean | null;
  hasAnimal?: boolean | null;
}

/**
 * Metadata for dreams entered from memory rather than freshly captured after waking.
 *
 * This lets Noctalia support "anchor dreams" from onboarding without creating a
 * second dream-like model. Missing metadata means a normal captured dream.
 */
export type DreamMemoryOrigin = 'captured' | 'remembered';

export type DreamMemoryCreatedFrom = 'onboarding' | 'journal' | 'profile' | 'lucid_trainer';

export type RememberedDreamKind =
  | 'old'
  | 'recurring'
  | 'nightmare'
  | 'lucid'
  | 'meaningful'
  | 'person';

export type DreamApproximatePeriod =
  | 'childhood'
  | 'teen_years'
  | 'years_ago'
  | 'months_ago'
  | 'recent'
  | 'unknown';

export type DreamStrongestFragment =
  | 'place'
  | 'person'
  | 'sensation'
  | 'image'
  | 'fear'
  | 'color'
  | 'other';

export interface DreamMemoryMetadata {
  version?: 1;
  origin?: DreamMemoryOrigin;
  anchorDream?: boolean;
  dejaVu?: boolean;
  recurring?: boolean;
  rememberedKind?: RememberedDreamKind;
  approximatePeriod?: DreamApproximatePeriod;
  strongestFragment?: DreamStrongestFragment;
  lingeringEmotion?: string;
  recurrenceNote?: string;
  createdFrom?: DreamMemoryCreatedFrom;
  createdFromOnboarding?: boolean;
}

export interface DreamSymbolInsight {
  name: string;
  meaning: string;
  /** The symbol dictionary entry this symbol is, linking it across dreams and languages. */
  symbolId?: string;
  /** For a symbol the dictionary does not know: the dreamer's own key, stable from dream to dream. */
  key?: string;
  /** When the dreamer first opened this personal symbol, which makes it theirs. */
  confirmedAt?: number;
  /** Verbatim words checked against this dream, never an interpretation. */
  sourceExcerpt?: string;
  /** Language of the generated label, independent of the original story. */
  language?: string;
  /** A user-separated occurrence. Keep the original key/id intact for undo. */
  separatedId?: string;
}

export interface DreamEmotionInsight {
  name: string;
  insight: string;
}

export interface DreamPersonalNote {
  id: string;
  text: string;
  createdAt: number;
  updatedAt: number;
}

export interface DreamAnalysis {
  id: number; // timestamp for unique ID and sorting
  remoteId?: number; // Supabase row id when persisted online
  clientRequestId?: string; // Idempotency key for creates to avoid duplicates
  /** Local-only recovery owned by the account that claimed an unfinished guest upload. */
  migrationRecovery?: { userId: string; mutationId: string; receiptId: string; remoteId: number; revisionId: string; operation?: 'delete'; localChanges?: boolean };
  revisionId?: string; // Server-side optimistic concurrency token
  updatedAt?: number; // Server timestamp for the latest accepted mutation
  clientUpdatedAt?: number; // Client timestamp for the latest local edit
  transcript: string;
  /** Original capture exchanges, retained on this device after narrative formatting. */
  captureOriginalTranscript?: string;
  /** Private, dated reflections; never part of the original story or AI context. */
  personalNotes?: DreamPersonalNote[];
  title: string;
  interpretation: string;
  /** Legacy storage key: an original poetic line for poetic prompt versions; older entries may contain an excerpt. */
  shareableQuote: string;
  // Structured analysis details from the enriched analysis output.
  // Absent on dreams analyzed before the feature shipped.
  symbols?: DreamSymbolInsight[];
  emotions?: DreamEmotionInsight[];
  reflectionQuestions?: string[];
  /** Version of the analysis prompt/schema that produced this reading (server-stamped). */
  promptVersion?: string;
  /**
   * Raw analysis_details JSON as stored in Supabase.
   * Known fields are also exposed on the dream; unknown keys stay here so they round-trip.
   */
  analysisDetails?: Record<string, unknown>;
  /**
   * Deterministic hash of the transcript that produced the current analysis.
   * Absent on legacy analyses so they stay unstaled until the next successful analysis.
   */
  analysisTranscriptHash?: string;
  imageUrl: string; // Full-resolution image for detail views
  thumbnailUrl?: string; // Smaller thumbnail for list views (optional for backward compatibility)
  imageUpdatedAt?: number; // Timestamp bump to force image refresh when replaced
  imageSource?: 'user' | 'ai'; // Track if the image comes from user upload or AI generation
  chatHistory: ChatMessage[];
  theme?: DreamTheme;
  dreamType: DreamType;
  memory?: DreamMemoryMetadata;
  isFavorite?: boolean;
  imageGenerationFailed?: boolean; // True if analysis succeeded but image generation failed
  syncState?: DreamSyncState;
  lastSyncedAt?: number;
  lastSyncError?: string;
  conflictRemoteDream?: DreamAnalysis;
  pendingSync?: boolean;

  // Subject detection from dream categorization
  // undefined = not yet checked, null = unknown/couldn't determine, true/false = explicitly detected
  hasPerson?: boolean | null;
  hasAnimal?: boolean | null;

  // Quota-related fields
  isAnalyzed?: boolean; // Whether AI analysis has been performed (separates recording from analysis)
  analyzedAt?: number; // Timestamp when analysis was completed
  analysisStatus?: AnalysisStatus; // Current status of analysis (for offline queue, idempotence)
  analysisRequestId?: string; // UUID for server-side idempotence
  explorationStartedAt?: number; // Timestamp when first chat message was sent (marks dream as "explored")
  /** Server-side reference while the illustration associated with this reading is pending. */
  analysisIllustrationJobId?: string;
  imageJobId?: string; // Local-only async image job tracking
  imageJobStatus?: ImageJobStatus; // Local-only async image job state
  imageJobRequestId?: string; // Idempotency key for the active image job
  imageJobErrorCode?: string; // Last async image failure code
  imageJobErrorMessage?: string; // Last async image failure message
}

export interface PendingImageJob {
  dreamId: number;
  remoteDreamId?: number;
  jobId: string;
  clientRequestId: string;
  status: ImageJobStatus;
  requestedAt: number;
  analysisRequestId?: string;
}

export interface NotificationSettings {
  weekdayEnabled: boolean;
  weekdayTime: string; // "HH:MM"
  weekendEnabled: boolean;
  weekendTime: string; // "HH:MM"
  /** Sunday-morning "your week in dreams" recap. Optional for settings saved before it existed. */
  weeklyRecapEnabled?: boolean;
  /** Evening heads-up on the night an ongoing streak would end. Optional for settings saved before it existed. */
  streakRiskEnabled?: boolean;
  /** Comeback nudges after 3 and 7 silent nights. Optional for settings saved before it existed. */
  inactivityNudgeEnabled?: boolean;
}

export interface RitualStepProgress {
  date: string; // Local date key YYYY-MM-DD
  steps: Partial<Record<RitualId, Record<string, boolean>>>;
}

export type JournalLayoutPreference = 'cards' | 'compact';

export type RecordingInputModePreference = 'text' | 'voice';

export type RecordingDraftReadResult =
  | { status: 'loaded'; value: string }
  | { status: 'absent' }
  | { status: 'error' };

/** Owner of a Capture draft; `guest` holds the draft typed while signed out. */
export type RecordingDraftScope = AccountScope;

export type DreamListReadResult =
  | { status: 'loaded'; value: DreamAnalysis[] }
  | { status: 'absent' }
  | { status: 'error' };

export interface DreamMutationPayload {
  dream?: DreamAnalysis;
  tombstone?: DreamAnalysis;
  dreamId?: number;
  remoteId?: number;
}

export interface DreamMutation {
  version: 1;
  id: string;
  userScope: string;
  entityType: 'dream';
  entityKey: string;
  operation: SyncMutationOperation;
  clientRequestId: string;
  baseRevision?: string;
  clientUpdatedAt: number;
  payload: DreamMutationPayload;
  /**
   * Updates only: the fields this edit changed, with the value each had before it (null when it
   * had none). They let the edit move onto a newer server row. Queues written by earlier versions
   * do not have it, and those versions ignore it.
   */
  before?: Partial<Record<keyof DreamAnalysis, unknown>>;
  status: SyncMutationStatus;
  retryCount: number;
  lastError?: string;
  createdAt: number;
  lastAttemptAt?: number;
  // Legacy aliases still read by migration/normalization paths for persisted queues.
  type?: SyncMutationOperation;
  dream?: DreamAnalysis;
  dreamId?: number;
  remoteId?: number;
}

/**
 * One quota metric. `limit`/`remaining` are null when unlimited.
 */
export interface QuotaMetric {
  used: number;
  limit: number | null;
  remaining: number | null;
}

/**
 * Quota usage information
 */
export interface QuotaUsage {
  analysis: QuotaMetric;
  exploration: QuotaMetric;
  messages: QuotaMetric; // For a specific dream
  /**
   * Illustration usage. Optional on older payloads.
   * Guest: existing device image pool. Plus: unlimited (`limit` null).
   * Authenticated free generic status is not a monthly illustration credit.
   */
  image?: QuotaMetric;
}

/**
 * Complete quota status for a user
 */
export interface QuotaStatus {
  tier: SubscriptionTier;
  usage: QuotaUsage;
  canAnalyze: boolean;
  canExplore: boolean;
  /**
   * Whether a standalone illustration request is currently allowed.
   * Guest: follows image remaining, not analysis remaining.
   * Plus: always true. Authenticated free generic status is false — images stay
   * bundled with a dream analysis request, not a monthly credit pool.
   * Optional on older payloads.
   */
  canGenerateImage?: boolean;
  reasons?: string[]; // Reasons why an action is blocked
  riskScore?: number;
  riskLevel?: 'low' | 'elevated' | 'high';
  /** Next monthly renewal supplied by the guest quota server. */
  guestQuotaResetsAt?: string;
  guestFirstDreamBonusAvailable?: boolean;
  guestFirstDreamBonusImageRequestId?: string;
  guestBootstrapStatus?: 'ready' | 'degraded' | 'disabled';
  guestBootstrapReasonCode?:
    | 'guest_session_unavailable'
    | 'guest_session_expired'
    | 'guest_platform_unsupported'
    | 'guest_quota_unavailable';
}

export type GuestDreamMigrationOwner = {
  userId: string;
  dreamIds: number[];
  /** A digest of each dream's writing when it was first sent, by dream id. */
  sent?: Record<string, string>;
};
