import { verifyAnalysisImageAuthorization } from '../api/services/analysisAuthorization.ts';
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { GUEST_LIMITS, corsHeaders } from '../api/lib/constants.ts';
import { buildDreamIllustrationPrompt, ensureImagePrompt, generateAndStoreImage } from '../api/services/imagePipeline.ts';
import { linksTo, takePreparedIllustration, type TakenPainting } from '../api/services/previewIllustration.ts';
import { transcriptSha256 } from '../api/lib/analysisPreview.ts';
import { hashAnalysisTranscript } from '../api/lib/analysisTranscriptHash.ts';
import { AI_REQUEST_LIMITS } from '../api/lib/aiRequestPolicy.ts';
import { resolveStoredTranscriptForAi } from '../api/lib/prompts.ts';
import { createStorageHelpers } from '../api/services/storage.ts';
import { resolveImageModel, type ImageGenerationTier } from '../api/services/geminiImages.ts';
import { reserveHdImageCredit, finishHdImageCredit } from '../api/services/hdImageQuota.ts';
import { requireHdIllustrationsEnabled } from '../api/lib/illustrationFlags.ts';
import {
  IMAGE_JOB_WORKER_AUTH_HEADER,
  createAdminClient,
  serializeImageJobError,
  triggerImageJobWorker,
  type ImageJobRow,
} from '../api/services/imageJobs.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders },
  });

const getRequiredEnv = (name: string): string => {
  const value = Deno.env.get(name)?.trim();
  if (!value) {
    throw new Error(`Missing ${name}`);
  }
  return value;
};

const isAuthorized = (req: Request, serviceRoleKey: string): boolean => {
  const authorization = req.headers.get('authorization')?.trim();
  const apikey = req.headers.get('apikey')?.trim();
  const workerSecret = req.headers.get(IMAGE_JOB_WORKER_AUTH_HEADER)?.trim();
  return (
    authorization === `Bearer ${serviceRoleKey}` ||
    apikey === serviceRoleKey ||
    workerSecret === serviceRoleKey
  );
};

type JobGateFailure = {
  allowed: false;
  errorCode: string;
  errorMessage: string;
  retryable: boolean;
};

type ImageTierDecision =
  | { allowed: true; tier: ImageGenerationTier }
  | JobGateFailure;

type GuestQuotaDecision =
  | { allowed: true; claimedAt: string | null }
  | JobGateFailure;

type FreeAnalysisClaimDecision =
  | { allowed: true }
  | JobGateFailure;

type RpcClient = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: any; error: { code?: string; message?: string } | null }>;
};

const asRpcClient = (adminClient: ReturnType<typeof createAdminClient>): RpcClient =>
  adminClient as unknown as RpcClient;

const normalizeEffectiveSubscriptionTier = (tier: unknown): 'free' | 'plus' =>
  tier === 'plus' ? 'plus' : 'free';

const resolveImageGenerationTier = async (
  adminClient: ReturnType<typeof createAdminClient>,
  userId: string | null
): Promise<ImageTierDecision> => {
  if (!userId) {
    return { allowed: true, tier: 'free' };
  }

  try {
    const { data, error } = await asRpcClient(adminClient).rpc('get_effective_subscription_tier', {
      p_user_id: userId,
    });

    if (error) {
      console.warn('[image-job-worker] Failed to resolve subscription tier for image routing', {
        code: error?.code ?? null,
      });
      return {
        allowed: false,
        errorCode: 'SUBSCRIPTION_STATUS_UNAVAILABLE',
        errorMessage: 'Subscription status unavailable',
        retryable: true,
      };
    }

    return { allowed: true, tier: normalizeEffectiveSubscriptionTier(data) };
  } catch {
    console.warn('[image-job-worker] Subscription tier check threw', {
      reason: 'unexpected_error',
    });
    return {
      allowed: false,
      errorCode: 'SUBSCRIPTION_STATUS_UNAVAILABLE',
      errorMessage: 'Subscription status unavailable',
      retryable: true,
    };
  }
};

const requireFreeAnalysisClaim = (
  adminClient: ReturnType<typeof createAdminClient>,
  job: ImageJobRow
): Promise<FreeAnalysisClaimDecision> => {
  if (!job.user_id) return Promise.resolve({ allowed: true });
  return verifyAnalysisImageAuthorization(adminClient, {
    userId: job.user_id, dreamId: job.dream_id, requestId: job.client_request_id,
  });
};

const releaseImageClaim = async (
  adminClient: ReturnType<typeof createAdminClient>,
  fingerprint: string | null,
  claimedAt: string | null
) => {
  if (!fingerprint) return true;
  try {
    const { error } = await asRpcClient(adminClient).rpc('release_guest_quota_claim', {
      p_fingerprint: fingerprint,
      p_quota_type: 'image',
      ...(claimedAt ? { p_claimed_at: claimedAt } : {}),
    });
    if (error) {
      console.warn('[image-job-worker] Failed to release guest image claim', {
        code: error?.code ?? null,
      });
      return false;
    }
    return true;
  } catch {
    console.warn('[image-job-worker] Failed to release guest image claim', {
      reason: 'unexpected_error',
    });
    return false;
  }
};

const clearGuestImageClaim = async (
  adminClient: ReturnType<typeof createAdminClient>,
  job: ImageJobRow,
  claimedAt: string | null
) => {
  const released = await releaseImageClaim(adminClient, job.guest_fingerprint, claimedAt);
  if (!released) {
    return false;
  }

  await updateJob(adminClient, job.id, {
    quota_claimed: false,
    quota_claimed_at: null,
  });
  return true;
};

export const claimSpecificJob = async (
  adminClient: ReturnType<typeof createAdminClient>,
  jobId: string
): Promise<ImageJobRow | null> => {
  const { data: currentJob, error: currentError } = await adminClient
    .from('ai_jobs')
    .select('*')
    .eq('id', jobId)
    .eq('job_type', 'generate_image')
    .limit(1)
    .maybeSingle();

  const normalizedCurrentJob = (currentJob ?? null) as ImageJobRow | null;

  if (currentError) {
    throw currentError;
  }

  if (
    !normalizedCurrentJob ||
    normalizedCurrentJob.status !== 'queued' ||
    normalizedCurrentJob.attempt_count >= normalizedCurrentJob.max_attempts
  ) {
    // A running job belongs to a different worker invocation. Returning it
    // would generate and spend twice for the same reserved monthly credit.
    return null;
  }

  const { data: claimedJob, error: claimError } = await adminClient
    .from('ai_jobs')
    .update({
      status: 'running',
      started_at: new Date().toISOString(),
      finished_at: null,
      error_code: null,
      error_message: null,
      attempt_count: normalizedCurrentJob.attempt_count + 1,
    })
    .eq('id', normalizedCurrentJob.id)
    .eq('job_type', 'generate_image')
    .eq('status', 'queued')
    .eq('attempt_count', normalizedCurrentJob.attempt_count)
    .select('*')
    .limit(1)
    .maybeSingle();

  if (claimError) {
    throw claimError;
  }

  return (claimedJob ?? null) as ImageJobRow | null;
};

const updateJob = async (
  adminClient: ReturnType<typeof createAdminClient>,
  jobId: string,
  values: Partial<ImageJobRow>
) => {
  const { error } = await adminClient.from('ai_jobs').update(values).eq('id', jobId);
  if (error) {
    throw error;
  }
};

export const IMAGE_RETRY_PAYLOAD_HASH_KEY = '_retryPayloadHash';

const readRetryPayloadHash = (payload: ImageJobRow['request_payload'] | null | undefined): string | null => {
  const value = (payload as { _retryPayloadHash?: unknown } | null | undefined)?._retryPayloadHash;
  return typeof value === 'string' && value.length > 0 ? value : null;
};

export const redactedRequestPayload = (job: ImageJobRow) => {
  const retryPayloadHash = readRetryPayloadHash(job.request_payload);
  return {
    redacted: true as const,
    hadPrompt: typeof job.request_payload?.prompt === 'string' && job.request_payload.prompt.length > 0,
    hadTranscript:
      typeof job.request_payload?.transcript === 'string'
      && job.request_payload.transcript.length > 0,
    hadPreviousImage: Boolean(job.request_payload?.previousImageUrl),
    ...(job.request_payload?.imageSize ? { imageSize: job.request_payload.imageSize } : {}),
    ...(retryPayloadHash ? { [IMAGE_RETRY_PAYLOAD_HASH_KEY]: retryPayloadHash } : {}),
    ...(job.request_payload?.analysisTranscriptSha256
      ? { analysisTranscriptSha256: job.request_payload.analysisTranscriptSha256 } : {}),
  };
};

const persistDreamImageFields = async (
  adminClient: ReturnType<typeof createAdminClient>,
  job: ImageJobRow,
  values: Record<string, unknown>
) => {
  if (job.dream_id == null) {
    return;
  }

  let query = adminClient
    .from('dreams')
    .update(values)
    .eq('id', job.dream_id);

  // Service-role writes bypass RLS. Authenticated jobs must stay bound to the
  // owning user; guest rows have no user_id and may omit dream_id entirely.
  if (job.user_id) {
    query = query.eq('user_id', job.user_id);
  }

  const { error } = await query;
  if (error) {
    throw error;
  }
};

export const persistDreamImageResult = async (
  adminClient: ReturnType<typeof createAdminClient>,
  job: ImageJobRow,
  imageUrl: string
) => {
  await persistDreamImageFields(adminClient, job, {
    image_url: imageUrl,
    image_generation_failed: false,
  });
};

/** Whether the dream was deleted while it was being painted. A read that fails is no answer: it stays. */
export const dreamWasDeleted = async (
  adminClient: ReturnType<typeof createAdminClient>,
  job: Pick<ImageJobRow, 'dream_id' | 'user_id'>
): Promise<boolean> => {
  if (job.dream_id == null || !job.user_id) return false;
  try {
    const { data, error } = await adminClient.from('dreams').select('id')
      .eq('id', job.dream_id).eq('user_id', job.user_id).maybeSingle();
    return !error && !data;
  } catch {
    return false;
  }
};

export const persistDreamImageFailure = async (
  adminClient: ReturnType<typeof createAdminClient>,
  job: ImageJobRow
) => {
  await persistDreamImageFields(adminClient, job, {
    image_generation_failed: true,
  });
};

export const markTerminalFailure = async (
  adminClient: ReturnType<typeof createAdminClient>,
  job: ImageJobRow,
  errorCode: string,
  errorMessage: string
) => {
  await updateJob(adminClient, job.id, {
    status: 'failed',
    request_payload: redactedRequestPayload(job),
    error_code: errorCode,
    error_message: errorMessage,
    finished_at: new Date().toISOString(),
  });
  if (job.request_payload?.imageSize === '2K' || job.request_payload?.imageSize === '4K') {
    await finishHdImageCredit(adminClient, job.id, false).catch(() => {
      // Quota reads/reservations reconcile failed jobs if bookkeeping is unavailable.
      console.warn('[image-job-worker] HD refund bookkeeping pending', { jobId: job.id });
    });
  }
  // A parallel failure belongs to the job until its matching analysis resolves.
  if (!job.request_payload?.analysisTranscriptSha256) await persistDreamImageFailure(adminClient, job);
};

/**
 * How an image job finds the painting its dream's analysis preview prepared: by the prompt it
 * carries (the prepared reading's, so the very painting the preview showed a band of), or by
 * the dream's text when it carries none, for a first illustration only: a dream painted again
 * from its text asks for a new painting. Only a standard size can be the prepared one.
 */
export const preparedPaintingMatch = (
  job: Pick<ImageJobRow, 'user_id' | 'dream_id'>,
  request: { prompt: string; previousImageUrl?: string | null; imageSize: string }
): 'prompt' | 'transcript' | null => {
  if (!job.user_id || job.dream_id == null || request.imageSize !== '1K') return null;
  if (request.prompt) return 'prompt';
  return request.previousImageUrl ? null : 'transcript';
};

/** The fingerprint of the dream's text as its analysis preview read it; undefined when it cannot be read. */
/**
 * Whether a prepared painting's job deletes the dream's former illustration: never when the
 * former one is this very painting (linked by a job that stopped before its bookkeeping).
 */
export const formerIllustrationGoes = (previousImageUrl: string | null | undefined, paintingPath: string): boolean =>
  Boolean(previousImageUrl) && !linksTo(previousImageUrl, paintingPath);

export const storedTranscriptSha256 = async (
  adminClient: ReturnType<typeof createAdminClient>,
  userId: string,
  dreamId: number
): Promise<string | undefined> => {
  // A dream that cannot be read is no answer: the job tries again rather than paint another.
  const unreadable = () => Object.assign(new Error('Dream unreadable'), { isTransient: true });
  let data: { transcript?: unknown } | null;
  try {
    const read = await adminClient.from('dreams').select('transcript')
      .eq('id', dreamId).eq('user_id', userId).maybeSingle();
    if (read.error) throw unreadable();
    data = read.data;
  } catch {
    throw unreadable();
  }
  if (!data) return undefined;
  const transcript = resolveStoredTranscriptForAi(data.transcript, AI_REQUEST_LIMITS.transcriptRequestChars);
  return transcript.ok ? await transcriptSha256(transcript.storedTranscript) : undefined;
};

/** Bounded exponential delay with 0.8–1.3 jitter, as for analyses. */
export const imageRetryDelayMs = (attempt: number, random = Math.random()): number =>
  Math.min(30_000, 1_000 * 2 ** Math.max(0, attempt - 1) * (0.8 + random * 0.5));

type RetryDependencies = {
  random?: () => number;
  sleep?: (ms: number) => Promise<void>;
  triggerWorker?: typeof triggerImageJobWorker;
};

/**
 * Puts the job back in the queue, waits, then calls this worker again for it.
 * Without that call a queued job only restarts when the app asks for its
 * status, so an illustration whose first attempt failed stayed unpainted for
 * as long as the app was closed. A failed call changes nothing: the queued row
 * is still picked up by the next status request.
 */
export const requeueJob = async (
  adminClient: ReturnType<typeof createAdminClient>,
  job: ImageJobRow,
  errorCode: string,
  errorMessage: string,
  worker: { supabaseUrl: string; serviceRoleKey: string },
  dependencies: RetryDependencies = {}
) => {
  await updateJob(adminClient, job.id, {
    status: 'queued',
    error_code: errorCode,
    error_message: errorMessage,
    finished_at: null,
  });
  const sleep = dependencies.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  await sleep(imageRetryDelayMs(job.attempt_count, (dependencies.random ?? Math.random)()));
  await (dependencies.triggerWorker ?? triggerImageJobWorker)({
    supabaseUrl: worker.supabaseUrl,
    serviceRoleKey: worker.serviceRoleKey,
    jobId: job.id,
  });
};

const claimGuestImageQuota = async (
  adminClient: ReturnType<typeof createAdminClient>,
  job: ImageJobRow
): Promise<GuestQuotaDecision> => {
  if (!job.guest_fingerprint || job.quota_claimed) {
    return { allowed: true, claimedAt: null };
  }

  const { data: quotaResult, error: quotaError } = await asRpcClient(adminClient).rpc(
    'claim_guest_image_job_quota',
    { p_job_id: job.id, p_limit: GUEST_LIMITS.image }
  );

  if (quotaError) {
    console.warn('[image-job-worker] Guest image quota claim failed', {
      jobId: job.id,
      code: quotaError?.code ?? null,
    });
    return {
      allowed: false,
      errorCode: 'GUEST_QUOTA_UNAVAILABLE',
      errorMessage: 'Guest quota unavailable',
      retryable: true,
    };
  }

  const parsed = (quotaResult ?? null) as Record<string, unknown> | null;
  if (!parsed || typeof parsed.allowed !== 'boolean') {
    console.warn('[image-job-worker] Guest image quota claim returned invalid payload', {
      jobId: job.id,
      hasPayload: !!parsed,
    });
    return {
      allowed: false,
      errorCode: 'GUEST_QUOTA_UNAVAILABLE',
      errorMessage: 'Guest quota unavailable',
      retryable: true,
    };
  }

  if (!parsed.allowed) {
    const isUpgraded = Boolean(parsed.is_upgraded);
    return {
      allowed: false,
      errorCode: isUpgraded ? 'GUEST_DEVICE_UPGRADED' : 'QUOTA_EXCEEDED',
      errorMessage: isUpgraded ? 'Login required' : 'Guest image limit reached',
      retryable: false,
    };
  }

  return { allowed: true, claimedAt: typeof parsed.claimed_at === 'string' ? parsed.claimed_at : null };
};

const processImageJob = async (input: {
  supabaseUrl: string;
  serviceRoleKey: string;
  storageBucket: string;
  jobId: string;
}) => {
  try {
    const adminClient = createAdminClient(input.supabaseUrl, input.serviceRoleKey);
    const job = await claimSpecificJob(adminClient, input.jobId);

    if (!job || job.status !== 'running') {
      return;
    }

    const requestPayload = job.request_payload ?? {};
    const analysisTranscriptHash = requestPayload.analysisTranscriptSha256;

    const imageTierDecision = await resolveImageGenerationTier(adminClient, job.user_id);
    if (!imageTierDecision.allowed) {
      if (imageTierDecision.retryable && job.attempt_count < job.max_attempts) {
        await requeueJob(
          adminClient,
          job,
          imageTierDecision.errorCode,
          imageTierDecision.errorMessage,
          input
        );
        return;
      }

      await markTerminalFailure(
        adminClient,
        job,
        imageTierDecision.errorCode,
        imageTierDecision.errorMessage
      );
      return;
    }

    if (imageTierDecision.tier === 'free' && job.user_id) {
      const analysisClaimDecision = await requireFreeAnalysisClaim(adminClient, job);
      if (!analysisClaimDecision.allowed) {
        if (analysisClaimDecision.retryable && job.attempt_count < job.max_attempts) {
          await requeueJob(
            adminClient,
            job,
            analysisClaimDecision.errorCode,
            analysisClaimDecision.errorMessage,
            input
          );
          return;
        }

        await markTerminalFailure(
          adminClient,
          job,
          analysisClaimDecision.errorCode,
          analysisClaimDecision.errorMessage
        );
        return;
      }
    }

    const apiKey = getRequiredEnv('GEMINI_API_KEY');
    let startedUpstream = false;
    let claimedAtThisRun: string | null = null;
    const imageSize = requestPayload.imageSize ?? '1K';
    const highResolution = imageSize === '2K' || imageSize === '4K';
    let takenPainting: TakenPainting | null = null;

    try {
      if (!['1K', '2K', '4K'].includes(imageSize)) {
        throw Object.assign(new Error('Invalid image resolution'), { status: 400 });
      }
      if (highResolution) {
        requireHdIllustrationsEnabled();
        if (imageTierDecision.tier !== 'plus') {
          throw Object.assign(new Error('High resolution requires Plus'), { code: 'HD_IMAGE_PLUS_REQUIRED' });
        }
        await reserveHdImageCredit(adminClient, job.user_id, job.id);
      }
      const quotaDecision = await claimGuestImageQuota(adminClient, job);
      if (!quotaDecision.allowed) {
        if (quotaDecision.retryable && job.attempt_count < job.max_attempts) {
          await requeueJob(adminClient, job, quotaDecision.errorCode, quotaDecision.errorMessage, input);
          return;
        }

        await markTerminalFailure(adminClient, job, quotaDecision.errorCode, quotaDecision.errorMessage);
        return;
      }
      claimedAtThisRun = quotaDecision.claimedAt;

      let prompt = String(requestPayload.prompt ?? '').trim();
      if (analysisTranscriptHash) {
        const { data: dream, error } = await adminClient.from('dreams')
          .select('transcript, analysis_request_id, analysis_status, image_url')
          .eq('user_id', job.user_id!).eq('id', job.dream_id!).maybeSingle();
        if (error) throw Object.assign(new Error('Dream unreadable'), { isTransient: true });
        const transcript = resolveStoredTranscriptForAi(dream?.transcript, AI_REQUEST_LIMITS.transcriptRequestChars);
        const stillCurrent = dream && dream.analysis_request_id === job.client_request_id
          && ['pending', 'done'].includes(dream.analysis_status) && !dream.image_url?.trim()
          && transcript.ok && await hashAnalysisTranscript(dream.transcript) === analysisTranscriptHash;
        if (!stillCurrent || !transcript.ok) {
          await markTerminalFailure(adminClient, job, 'IMAGE_REQUEST_SUPERSEDED', 'The dream changed before illustration');
          return;
        }
        prompt = buildDreamIllustrationPrompt(transcript.promptTranscript);
      }
      // The painting prepared with the dream's analysis preview, from this same prompt (or,
      // asked with the dream's text only, from this same text), is this illustration: it is
      // not painted twice.
      const prepared = analysisTranscriptHash ? null
        : preparedPaintingMatch(job, { prompt, previousImageUrl: requestPayload.previousImageUrl, imageSize });
      // A painting still under way after the wait is waited for again by a later attempt; the
      // last one paints rather than fail.
      const retryWhileLive = job.attempt_count < job.max_attempts;
      takenPainting = prepared === 'transcript'
        ? await takePreparedIllustration(adminClient, {
          bucket: input.storageBucket, userId: job.user_id!, dreamId: job.dream_id!,
          transcriptSha256: await storedTranscriptSha256(adminClient, job.user_id!, job.dream_id!),
          retryWhileLive,
        })
        : null;
      if (!prompt && !takenPainting) {
        startedUpstream = true;
        prompt = await ensureImagePrompt({
          apiKey,
          prompt: requestPayload.prompt,
          transcript: requestPayload.transcript,
        });
      } else if (prepared === 'prompt') {
        takenPainting = await takePreparedIllustration(adminClient, {
          bucket: input.storageBucket, userId: job.user_id!, dreamId: job.dream_id!, prompt, retryWhileLive,
        });
      }
      const preparedImageUrl = takenPainting?.url ?? null;

      startedUpstream = true;
      const ownerId = job.user_id ?? `guest_${job.guest_fingerprint ?? 'guest'}`;
      const result = preparedImageUrl ? { imageUrl: preparedImageUrl } : await generateAndStoreImage({
        apiKey,
        model: resolveImageModel(imageTierDecision.tier, undefined, imageSize),
        imageSize,
        prompt,
        previousImageUrl: requestPayload.previousImageUrl,
        supabaseUrl: input.supabaseUrl,
        supabaseServiceRoleKey: input.serviceRoleKey,
        storageBucket: input.storageBucket,
        ownerId,
      });

      if (analysisTranscriptHash) {
        if (!('storedImageUrl' in result) || !result.storedImageUrl) {
          throw Object.assign(new Error('Parallel illustration storage failed'), { isTransient: true });
        }
        const finish = () => asRpcClient(adminClient).rpc('finish_parallel_dream_illustration', {
          p_image_job_id: job.id, p_image_url: result.storedImageUrl,
        });
        // A lost response retries the idempotent database write with the existing image.
        let finished = await finish();
        if (finished.error) finished = await finish();
        if (finished.error) throw finished.error;
        if (finished.data === 'stale') {
          await createStorageHelpers({
            supabaseUrl: input.supabaseUrl, supabaseServiceRoleKey: input.serviceRoleKey,
            storageBucket: input.storageBucket, ownerId,
          }).deleteImageFromStorage(result.storedImageUrl, ownerId);
        }
        return;
      }

      await persistDreamImageResult(adminClient, job, result.imageUrl);
      // Nothing names the picture of a dream deleted meanwhile: it would stay in Storage. Nor
      // does the erasure queue for a prepared painting, moved since the deletion read its place.
      if (await dreamWasDeleted(adminClient, job)) {
        await createStorageHelpers({
          supabaseUrl: input.supabaseUrl, supabaseServiceRoleKey: input.serviceRoleKey,
          storageBucket: input.storageBucket, ownerId,
        }).deleteImageFromStorage(result.imageUrl, ownerId);
      }
      // The prepared painting replaces the former illustration only once the dream holds it.
      const formerImageUrl = requestPayload.previousImageUrl;
      if (takenPainting && formerImageUrl && formerIllustrationGoes(formerImageUrl, takenPainting.path)) {
        await createStorageHelpers({
          supabaseUrl: input.supabaseUrl,
          supabaseServiceRoleKey: input.serviceRoleKey,
          storageBucket: input.storageBucket,
          ownerId,
        }).deleteImageFromStorage(formerImageUrl, ownerId).catch(() => {
          console.warn('[image-job-worker] former illustration left in storage', { jobId: job.id });
        });
      }
      await updateJob(adminClient, job.id, {
        status: 'succeeded',
        request_payload: redactedRequestPayload(job),
        result_payload: {
          imageUrl: result.imageUrl,
        },
        error_code: null,
        error_message: null,
        finished_at: new Date().toISOString(),
      });
      // Stored with the dream and the job: the prepared painting is this illustration for good.
      await takenPainting?.settle();
      takenPainting = null;
      if (highResolution) {
        // A failed bookkeeping update must never regenerate an already stored image.
        // The reservation still counts towards the monthly limit.
        await finishHdImageCredit(adminClient, job.id, true).catch(() => {
          console.warn('[image-job-worker] HD completion bookkeeping pending', { jobId: job.id });
        });
      }
    } catch (error) {
      // Not stored: the prepared painting waits for the next attempt instead of being paid again.
      // Stored already (only the job's bookkeeping failed): the job is done, nothing is painted again.
      // The painting stays held until the job is marked done: a retry finds it linked.
      if (takenPainting && await takenPainting.release()) {
        try {
          await updateJob(adminClient, job.id, {
            status: 'succeeded',
            request_payload: redactedRequestPayload(job),
            result_payload: { imageUrl: takenPainting.url },
            error_code: null,
            error_message: null,
            finished_at: new Date().toISOString(),
          });
          await takenPainting.settle();
          return;
        } catch {
          console.warn('[image-job-worker] prepared illustration bookkeeping pending', { jobId: job.id });
        }
      }
      const serialized = serializeImageJobError(error);
      let guestClaimCleared = false;
      if (claimedAtThisRun && !startedUpstream) {
        guestClaimCleared = await clearGuestImageClaim(adminClient, job, claimedAtThisRun);
      }

      if (serialized.retryable && job.attempt_count < job.max_attempts) {
        await requeueJob(adminClient, job, serialized.errorCode, serialized.errorMessage, input);
        return;
      }

      if (!guestClaimCleared && job.guest_fingerprint && (job.quota_claimed || claimedAtThisRun)) {
        await clearGuestImageClaim(adminClient, job, claimedAtThisRun ?? job.quota_claimed_at);
      }

      await markTerminalFailure(adminClient, job, serialized.errorCode, serialized.errorMessage);
    }
  } catch {
    console.error('[image-job-worker] Unhandled background failure');
  }
};

const runInBackground = (task: Promise<void>): boolean => {
  const edgeRuntime = (globalThis as {
    EdgeRuntime?: { waitUntil?: (promise: Promise<unknown>) => void };
  }).EdgeRuntime;
  if (typeof edgeRuntime?.waitUntil !== 'function') {
    return false;
  }
  edgeRuntime.waitUntil(task);
  return true;
};

export const handleImageJobWorkerRequest = async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = getRequiredEnv('SUPABASE_URL');
    const serviceRoleKey = getRequiredEnv('SUPABASE_SERVICE_ROLE_KEY');
    const storageBucket = Deno.env.get('SUPABASE_STORAGE_BUCKET')?.trim() || 'dream-images';

    if (!isAuthorized(req, serviceRoleKey)) {
      return json({ error: 'Unauthorized' }, 401);
    }

    const body = (await req.json().catch(() => ({}))) as { jobId?: string };
    const jobId = String(body?.jobId ?? '').trim();
    if (!jobId) {
      return json({ error: 'Missing jobId' }, 400);
    }

    const task = processImageJob({ supabaseUrl, serviceRoleKey, storageBucket, jobId });
    if (runInBackground(task)) {
      return json({ ok: true, jobId, status: 'accepted' }, 202);
    }

    await task;
    return json({ ok: true, jobId, status: 'processed' });
  } catch {
    console.error('[image-job-worker] Unhandled request failure');
    return json({ error: 'Internal server error' }, 500);
  }
};

const shouldListenForWorkerRequests = (): boolean =>
  import.meta.main
  || typeof (globalThis as { EdgeRuntime?: unknown }).EdgeRuntime !== 'undefined';

if (shouldListenForWorkerRequests()) {
  serve(handleImageJobWorkerRequest);
}
