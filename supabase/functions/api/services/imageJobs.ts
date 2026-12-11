import { createClient } from 'jsr:@supabase/supabase-js@2.119.2';
import { OUTBOUND_REQUEST_TIMEOUT_MS } from '../lib/constants.ts';
import { classifyGeminiError } from './gemini.ts';

export type ImageJobStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export type ImageJobRequestPayload = {
  imageSize?: '1K' | '2K' | '4K';
  prompt?: string | null;
  transcript?: string | null;
  previousImageUrl?: string | null;
  analysisTranscriptSha256?: string;
  pendingImageUrl?: string;
  redacted?: boolean;
  hadPrompt?: boolean;
  hadTranscript?: boolean;
  hadPreviousImage?: boolean;
};

export type ImageJobResultPayload = {
  imageUrl?: string;
  imageBytes?: string;
  prompt?: string;
};

export type ImageJobRow = {
  id: string;
  user_id: string | null;
  guest_fingerprint: string | null;
  dream_id: number | null;
  job_type: 'generate_image';
  status: ImageJobStatus;
  request_payload: ImageJobRequestPayload;
  result_payload: ImageJobResultPayload | null;
  error_code: string | null;
  error_message: string | null;
  attempt_count: number;
  max_attempts: number;
  client_request_id: string;
  quota_claimed: boolean;
  quota_claimed_at: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
};

type Actor = {
  userId: string | null;
  guestFingerprint: string | null;
};

export const parallelDreamIllustrationsEnabled = () =>
  Deno.env.get('DREAMER_PARALLEL_ILLUSTRATIONS') !== 'false';

const readPositiveEnv = (name: string, fallback: number, maximum: number): number => {
  const parsed = Number(Deno.env.get(name));
  return Number.isSafeInteger(parsed) && parsed > 0
    ? Math.min(parsed, maximum)
    : fallback;
};

export const resolveImageJobAdmissionPolicy = (
  tier: 'free' | 'plus',
  isGuest: boolean
) => {
  const actorClass = isGuest ? 'GUEST' : tier === 'plus' ? 'PLUS' : 'FREE';
  const defaults = isGuest
    ? { maxActive: 1, maxPerWindow: 2 }
    : tier === 'plus'
      ? { maxActive: 2, maxPerWindow: 12 }
      : { maxActive: 1, maxPerWindow: 4 };

  return {
    maxAttempts: readPositiveEnv('AI_IMAGE_MAX_ATTEMPTS', 3, 5),
    maxActive: readPositiveEnv(`AI_IMAGE_MAX_ACTIVE_${actorClass}`, defaults.maxActive, 10),
    windowSeconds: readPositiveEnv('AI_IMAGE_RATE_WINDOW_SECONDS', 600, 86400),
    maxPerWindow: readPositiveEnv(
      `AI_IMAGE_MAX_PER_WINDOW_${actorClass}`,
      defaults.maxPerWindow,
      1000
    ),
    maxGlobalActive: readPositiveEnv('AI_IMAGE_MAX_GLOBAL_ACTIVE', 200, 10000),
  };
};

const WORKER_FUNCTION_NAME = 'image-job-worker';
export const IMAGE_JOB_WORKER_AUTH_HEADER = 'x-image-job-worker-secret';

export const createAdminClient = (supabaseUrl: string, serviceRoleKey: string) =>
  createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

export const buildImageJobActorFilter = (
  query: any,
  actor: Actor
) => {
  if (actor.userId) {
    return query.eq('user_id', actor.userId).is('guest_fingerprint', null);
  }
  return query.is('user_id', null).eq('guest_fingerprint', actor.guestFingerprint ?? '');
};

export const serializeImageJobError = (error: unknown): {
  errorCode: string;
  errorMessage: string;
  retryable: boolean;
} => {
  const candidate = error as Record<string, unknown> | null;
  const explicitCode = typeof candidate?.code === 'string' ? candidate.code : null;

  if (explicitCode && ['HD_IMAGE_DISABLED', 'HD_IMAGE_QUOTA_EXCEEDED', 'HD_IMAGE_PLUS_REQUIRED', 'HD_IMAGE_QUOTA_UNAVAILABLE'].includes(explicitCode)) {
    return { errorCode: explicitCode, errorMessage: 'High-resolution illustration unavailable', retryable: explicitCode === 'HD_IMAGE_QUOTA_UNAVAILABLE' };
  }

  if (explicitCode === 'QUOTA_EXCEEDED' || explicitCode === 'GUEST_DEVICE_UPGRADED') {
    return {
      errorCode: explicitCode,
      errorMessage:
        typeof candidate?.message === 'string' ? candidate.message : 'Quota check failed',
      retryable: false,
    };
  }

  const classified = classifyGeminiError(error);
  const retryable = Boolean(candidate?.isTransient) || classified.canRetry;

  // Preserve the terminal image-provider categories already deployed in api v105.
  const terminalProviderCodes: Record<number, string> = {
    400: 'IMAGE_REQUEST_INVALID', 401: 'IMAGE_AUTH_FAILED',
    403: 'IMAGE_ACCESS_DENIED', 404: 'IMAGE_MODEL_NOT_FOUND',
  };
  if (terminalProviderCodes[classified.status]) {
    return { errorCode: terminalProviderCodes[classified.status], errorMessage: classified.userMessage, retryable: false };
  }

  if (classified.status === 429) {
    return {
      errorCode: 'IMAGE_TRANSIENT',
      errorMessage: 'The image service is temporarily busy. Please retry shortly.',
      retryable: true,
    };
  }

  if (classified.status >= 500) {
    return {
      errorCode: 'IMAGE_TRANSIENT',
      errorMessage: classified.userMessage,
      retryable: true,
    };
  }

  const lowerMessage = String(candidate?.message ?? '').toLowerCase();
  if (lowerMessage.includes('blockreason') || lowerMessage.includes('content blocked')) {
    return {
      errorCode: 'IMAGE_BLOCKED',
      errorMessage: 'This dream imagery could not be generated due to content guidelines.',
      retryable: false,
    };
  }

  return {
    errorCode: explicitCode ?? 'IMAGE_JOB_FAILED',
    errorMessage: classified.userMessage,
    retryable,
  };
};

export const triggerImageJobWorker = async (options: {
  supabaseUrl: string;
  serviceRoleKey: string | null;
  jobId: string;
}): Promise<boolean> => {
  if (!options.serviceRoleKey) {
    return false;
  }

  try {
    const response = await fetch(`${options.supabaseUrl}/functions/v1/${WORKER_FUNCTION_NAME}`, {
      method: 'POST',
      headers: {
        // This internal function has verify_jwt=false and authenticates the
        // dedicated worker header itself. Opaque sb_secret keys must not be
        // sent as bearer tokens because the gateway tries to parse them as JWTs.
        apikey: options.serviceRoleKey,
        [IMAGE_JOB_WORKER_AUTH_HEADER]: options.serviceRoleKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ jobId: options.jobId }),
      // The worker answers as soon as it has taken the job; it never holds the call.
      signal: AbortSignal.timeout(OUTBOUND_REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      console.warn('[api] Failed to trigger image job worker', {
        jobId: options.jobId,
        status: response.status,
      });
    }

    return response.ok;
  } catch {
    console.warn('[api] Failed to trigger image job worker', {
      jobId: options.jobId,
      reason: 'network_error',
    });
    return false;
  }
};

export const mapImageJobStatusResponse = (job: ImageJobRow) => ({
  jobId: job.id,
  status: job.status,
  resultPayload: job.result_payload,
  errorCode: job.error_code,
  errorMessage: job.error_message,
  clientRequestId: job.client_request_id,
});
