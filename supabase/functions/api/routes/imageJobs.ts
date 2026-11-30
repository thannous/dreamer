import { verifyAnalysisImageAuthorization } from '../services/analysisAuthorization.ts';
import { corsHeaders, GUEST_LIMITS } from '../lib/constants.ts';
import { isHdIllustrationsEnabled } from '../lib/illustrationFlags.ts';
import { requireGuestSession } from '../lib/guards.ts';
import { claimGuestQaPaidCall } from '../lib/guestQa.ts';
import {
  PLUS_DAILY_LIMITS,
  PLUS_DAILY_WINDOW_SECONDS,
  plusDailyLimitResponse,
} from '../lib/plusDailyLimits.ts';
import {
  AI_REQUEST_LIMITS,
  aiInputErrorResponse,
  isValidClientRequestId,
  validateBoundedText,
} from '../lib/aiRequestPolicy.ts';
import { boundTranscriptForPrompt } from '../lib/prompts.ts';
import { hashAiActor } from '../services/aiAdmission.ts';
import type { ApiContext } from '../types.ts';
import {
  buildImageJobActorFilter,
  createAdminClient,
  mapImageJobStatusResponse,
  triggerImageJobWorker,
  type ImageJobRow,
} from '../services/imageJobs.ts';

type GuestQuotaStatus = {
  image_count?: number;
  is_upgraded?: boolean;
  first_dream_bonus_request_id?: string;
};

type ImageJobAdmission = {
  allowed?: boolean;
  duplicate?: boolean;
  requeued?: boolean;
  code?:
    | 'AI_GLOBAL_BACKLOG_LIMIT'
    | 'AI_ACTOR_CONCURRENCY_LIMIT'
    | 'AI_ACTOR_RATE_LIMIT'
    | 'AI_IDEMPOTENCY_KEY_REUSED'
    | 'AI_JOB_ATTEMPTS_EXHAUSTED';
  retry_after_seconds?: number;
  job?: ImageJobRow;
};

export type ImageJobHandlerDependencies = {
  createAdminClient?: typeof createAdminClient;
  triggerImageJobWorker?: typeof triggerImageJobWorker;
};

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

const imageAdmissionBlockedResponse = (admission: ImageJobAdmission): Response => {
  if (admission.code === 'AI_JOB_ATTEMPTS_EXHAUSTED') {
    return new Response(JSON.stringify({ error: 'Image retry budget exhausted', code: admission.code }), {
      status: 409, headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  }
  if (admission.code === 'AI_IDEMPOTENCY_KEY_REUSED') {
    return new Response(
      JSON.stringify({
        error: 'Image request id is already bound to different input',
        code: admission.code,
      }),
      {
        status: 409,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      }
    );
  }
  const retryAfter = Number.isFinite(admission.retry_after_seconds)
    ? Math.max(1, Math.floor(admission.retry_after_seconds ?? 1))
    : 30;
  const globalBacklog = admission.code === 'AI_GLOBAL_BACKLOG_LIMIT';
  return new Response(
    JSON.stringify({
      error: globalBacklog ? 'AI service is temporarily busy' : 'Too many image requests',
      code: admission.code ?? 'AI_ADMISSION_DENIED',
      retryAfter,
    }),
    {
      status: globalBacklog ? 503 : 429,
      headers: {
        'Content-Type': 'application/json',
        'Retry-After': String(retryAfter),
        ...corsHeaders,
      },
    }
  );
};

const toCount = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
};

const normalizeEffectiveSubscriptionTier = (tier: unknown): 'free' | 'plus' =>
  tier === 'plus' ? 'plus' : 'free';

type DreamImageAuthorizationContext = {
  id: number;
  analysis_request_id?: string | null;
  analysis_status?: string | null;
  is_analyzed?: boolean | null;
  image_url?: string | null;
};

export const canCreateImageJobForTier = (input: {
  tier: 'free' | 'plus';
  userId?: string | null;
  dream?: DreamImageAuthorizationContext | null;
  clientRequestId: string;
}): boolean => {
  if (!input.userId || input.tier === 'plus') {
    return true;
  }

  return Boolean(
    input.dream &&
      input.dream.analysis_request_id === input.clientRequestId &&
      (
        (input.dream.analysis_status === 'pending' && input.dream.is_analyzed !== true) ||
        (
          input.dream.analysis_status === 'done' &&
          input.dream.is_analyzed === true &&
          !input.dream.image_url?.trim()
        )
      )
  );
};

const serviceUnavailable = (message = 'Service unavailable') =>
  new Response(JSON.stringify({ error: message }), {
    status: 503,
    headers: { 'Content-Type': 'application/json', ...corsHeaders },
  });

const freeImageAnalysisRequiredResponse = () =>
  new Response(
    JSON.stringify({
      error: 'Free image generation must be linked to an authorized analysis',
      code: 'FREE_IMAGE_ANALYSIS_REQUIRED',
      userMessage: 'Start a new dream analysis to generate its image.',
    }),
    {
      status: 402,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    }
  );

/** Hourly buckets written by the daily budget of the old synchronous image route. */
const LEGACY_IMAGE_DAILY_CAPABILITY = 'generate_image_legacy_day';

type ImageHistoryClient = Pick<ReturnType<typeof createAdminClient>, 'from'>;

/**
 * Plus illustrates every dream, subject to abuse prevention: at most
 * PLUS_DAILY_LIMITS.image new illustrations per rolling 24 hours. Image jobs
 * (failed ones left out) and the old /generateImage route count together: an
 * older app version, or a direct call, does not get a second allowance.
 */
export const checkPlusDailyImageCeiling = async (
  adminClient: ImageHistoryClient,
  userId: string,
  now = Date.now()
): Promise<Response | null> => {
  const since = new Date(now - PLUS_DAILY_WINDOW_SECONDS * 1000).toISOString();
  const { data: recent, error } = await adminClient
    .from('ai_jobs')
    .select('created_at')
    .eq('job_type', 'generate_image')
    .eq('user_id', userId)
    .neq('status', 'failed')
    .gt('created_at', since)
    .order('created_at', { ascending: false })
    .limit(PLUS_DAILY_LIMITS.image);
  if (error) return serviceUnavailable();
  const jobs = recent?.length ?? 0;

  if (jobs >= PLUS_DAILY_LIMITS.image) {
    // Once the oldest of these leaves the window, fewer than the limit remain in it.
    const releasedAt = Date.parse(String(recent![PLUS_DAILY_LIMITS.image - 1].created_at))
      + PLUS_DAILY_WINDOW_SECONDS * 1000;
    return plusDailyLimitResponse({
      code: 'DAILY_IMAGE_LIMIT',
      dailyLimit: PLUS_DAILY_LIMITS.image,
      retryAfterSeconds: Number.isFinite(releasedAt) ? (releasedAt - now) / 1000 : null,
    });
  }

  // Same actor key and hash as the admission that fills these buckets.
  const { data: buckets, error: bucketsError } = await adminClient
    .from('ai_rate_limit_buckets')
    .select('request_count')
    .eq('actor_hash', await hashAiActor(`user:${userId}`))
    .eq('capability', LEGACY_IMAGE_DAILY_CAPABILITY)
    .gt('window_started_at', since)
    .limit(25);
  if (bucketsError) return serviceUnavailable();
  const legacy = (buckets ?? []).reduce(
    (total: number, bucket: { request_count?: unknown }) => total + (Number(bucket.request_count) || 0),
    0
  );
  if (jobs + legacy < PLUS_DAILY_LIMITS.image) return null;

  return plusDailyLimitResponse({ code: 'DAILY_IMAGE_LIMIT', dailyLimit: PLUS_DAILY_LIMITS.image });
};

/**
 * The ceiling for a new image job. A retry of an admitted request is not a new
 * image, and an analysis of the same 24 hours keeps its own illustration (its
 * request id has a receipt): the analysis ceiling bounds those.
 */
export const checkPlusDailyImageLimit = async (
  adminClient: ImageHistoryClient,
  userId: string,
  clientRequestId: string,
  now = Date.now()
): Promise<Response | null> => {
  const { data: existing, error: existingError } = await adminClient
    .from('ai_jobs')
    .select('id')
    .eq('job_type', 'generate_image')
    .eq('user_id', userId)
    .eq('client_request_id', clientRequestId)
    .limit(1);
  if (existingError) return serviceUnavailable();
  if (existing?.length) return null;

  const since = new Date(now - PLUS_DAILY_WINDOW_SECONDS * 1000).toISOString();
  const { data: receipt, error: receiptError } = await adminClient
    .from('quota_usage')
    .select('id')
    .eq('user_id', userId)
    .eq('quota_type', 'analysis')
    .eq('metadata->>analysis_request_id', clientRequestId)
    .gt('occurred_at', since)
    .limit(1);
  if (receiptError) return serviceUnavailable();
  if (receipt?.length) return null;

  return checkPlusDailyImageCeiling(adminClient, userId, now);
};

const resolveImageGenerationTier = async (
  supabase: ApiContext['supabase'],
  userId: string | null | undefined,
  route: string
): Promise<{ tier: 'free' | 'plus' } | { response: Response }> => {
  if (!userId) {
    return { tier: 'free' };
  }

  const { data, error } = await supabase.rpc('get_effective_subscription_tier', {
    p_user_id: userId,
  });

  if (error) {
    console.warn(`[api] ${route}: failed to resolve subscription tier for image routing`, {
      code: error?.code ?? null,
    });
    return { response: serviceUnavailable('Subscription status unavailable') };
  }

  return { tier: normalizeEffectiveSubscriptionTier(data) };
};

const triggerWorkerAndLog = async (
  options: {
    supabaseUrl: string;
    serviceRoleKey: string;
    jobId: string;
  },
  triggerWorker: typeof triggerImageJobWorker = triggerImageJobWorker
) => {
  const triggered = await triggerWorker(options);
  if (!triggered) {
    console.warn('[api] /image-jobs worker trigger returned false', { jobId: options.jobId });
  }
};

const shouldTriggerImageJobWorker = (
  admission: ImageJobAdmission,
  job: ImageJobRow
): boolean =>
  admission.requeued === true
  || job.status === 'queued'
  || job.status === 'running';

export async function handleCreateImageJob(
  ctx: ApiContext,
  dependencies: ImageJobHandlerDependencies = {}
): Promise<Response> {
  const { req, user, supabase, supabaseUrl, supabaseServiceRoleKey } = ctx;
  const adminFactory = dependencies.createAdminClient ?? createAdminClient;
  const triggerWorker = dependencies.triggerImageJobWorker ?? triggerImageJobWorker;

  if (!supabaseServiceRoleKey) {
    return serviceUnavailable();
  }

  try {
    const body = (await req.json()) as {
      prompt?: string;
      transcript?: string;
      previousImageUrl?: string;
      clientRequestId?: string;
      dreamId?: number | null;
      imageSize?: unknown;
    };

    const guestCheck = await requireGuestSession(req, null, user);
    if (guestCheck instanceof Response) {
      return guestCheck;
    }

    const promptInput = validateBoundedText(body?.prompt, {
      field: 'prompt',
      maxChars: AI_REQUEST_LIMITS.imagePromptChars,
      required: false,
    });
    if (!promptInput.ok) return aiInputErrorResponse(promptInput);
    const transcriptInput = validateBoundedText(body?.transcript, {
      field: 'transcript',
      maxChars: AI_REQUEST_LIMITS.transcriptRequestChars,
      required: false,
    });
    if (!transcriptInput.ok) return aiInputErrorResponse(transcriptInput);
    const previousImageInput = validateBoundedText(body?.previousImageUrl, {
      field: 'previousImageUrl',
      maxChars: AI_REQUEST_LIMITS.previousImageUrlChars,
      required: false,
    });
    if (!previousImageInput.ok) return aiInputErrorResponse(previousImageInput);
    const clientRequestInput = validateBoundedText(body?.clientRequestId, {
      field: 'clientRequestId',
      maxChars: AI_REQUEST_LIMITS.clientRequestIdChars,
    });
    if (!clientRequestInput.ok) return aiInputErrorResponse(clientRequestInput);

    const prompt = promptInput.value;
    const transcript = boundTranscriptForPrompt(transcriptInput.value).text;
    const previousImageUrl = previousImageInput.value;
    const clientRequestId = clientRequestInput.value;
    const requestedDreamId =
      typeof body?.dreamId === 'number'
        && Number.isSafeInteger(body.dreamId)
        && body.dreamId > 0
        ? Math.trunc(body.dreamId)
        : null;

    if (!isValidClientRequestId(clientRequestId)) {
      return aiInputErrorResponse({
        ok: false,
        code: 'INVALID_INPUT',
        field: 'clientRequestId',
      });
    }

    if (body.dreamId != null && requestedDreamId == null) {
      return aiInputErrorResponse({
        ok: false,
        code: 'INVALID_INPUT',
        field: 'dreamId',
      });
    }

    if (!prompt && !transcript) {
      return new Response(JSON.stringify({ error: 'Missing prompt or transcript' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    let dreamId: number | null = null;
    let dreamAuthorizationContext: DreamImageAuthorizationContext | null = null;
    if (requestedDreamId != null && user) {
      const { data: dream, error: dreamError } = await supabase
        .from('dreams')
        .select('id, analysis_request_id, analysis_status, is_analyzed, image_url')
        .eq('id', requestedDreamId)
        .single();

      if (dreamError || !dream) {
        return new Response(JSON.stringify({ error: 'Dream not found' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json', ...corsHeaders },
        });
      }

      dreamId = dream.id;
      dreamAuthorizationContext = dream as DreamImageAuthorizationContext;
    }

    const tierResolution = await resolveImageGenerationTier(
      supabase,
      user?.id ?? null,
      '/image-jobs'
    );
    if ('response' in tierResolution) {
      return tierResolution.response;
    }

    const imageSize = body.imageSize ?? '1K';
    if (!['1K', '2K', '4K'].includes(imageSize as string)) {
      return new Response(JSON.stringify({ error: 'Invalid image size' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    if (imageSize !== '1K' && !isHdIllustrationsEnabled()) {
      return new Response(JSON.stringify({ error: 'High resolution is disabled', code: 'HD_IMAGE_DISABLED' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    if (imageSize !== '1K' && (!user || tierResolution.tier !== 'plus')) {
      return new Response(JSON.stringify({ error: 'High resolution requires Plus', code: 'HD_IMAGE_PLUS_REQUIRED' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (!canCreateImageJobForTier({
      tier: tierResolution.tier,
      userId: user?.id ?? null,
      dream: dreamAuthorizationContext,
      clientRequestId,
    })) {
      console.log('[api] /image-jobs: blocked unlinked free image generation', {
        hasDream: dreamId != null,
      });
      return freeImageAnalysisRequiredResponse();
    }

    const adminClient = adminFactory(supabaseUrl, supabaseServiceRoleKey);

    // A completed analysis cannot acquire a missing pre-provider receipt by waiting.
    // Reject it before creating/retrying a job; never trust client-written done flags.
    if (user && tierResolution.tier === 'free' && dreamAuthorizationContext?.is_analyzed === true) {
      const authorization = await verifyAnalysisImageAuthorization(adminClient, {
        userId: user.id, dreamId, requestId: clientRequestId, analysisComplete: true,
      });
      if (!authorization.allowed) {
        if (authorization.retryable) return serviceUnavailable(authorization.errorMessage);
        return freeImageAnalysisRequiredResponse();
      }
    }

    if (user && tierResolution.tier === 'plus') {
      const dailyLimit = await checkPlusDailyImageLimit(adminClient, user.id, clientRequestId);
      if (dailyLimit) return dailyLimit;
    }

    if (!user && guestCheck.fingerprint) {
      const { data: status, error: statusError } = await adminClient.rpc('get_guest_quota_status', {
        p_fingerprint: guestCheck.fingerprint,
      });

      if (statusError) {
        console.error('[api] /image-jobs: guest quota status check failed', {
          code: statusError?.code ?? null,
        });
        return serviceUnavailable('Guest quota unavailable');
      }

      const parsed = (status ?? {}) as GuestQuotaStatus;
      const used = toCount(parsed.image_count);
      const isUpgraded = Boolean(parsed.is_upgraded);

      if (isUpgraded) {
        return new Response(
          JSON.stringify({
            error: 'Login required',
            code: 'GUEST_DEVICE_UPGRADED',
            isUpgraded: true,
            usage: { image: { used, limit: GUEST_LIMITS.image } },
          }),
          {
            status: 403,
            headers: { 'Content-Type': 'application/json', ...corsHeaders },
          }
        );
      }

      if (used >= GUEST_LIMITS.image && parsed.first_dream_bonus_request_id !== clientRequestId) {
        return new Response(
          JSON.stringify({
            error: 'Guest image limit reached',
            code: 'QUOTA_EXCEEDED',
            usage: { image: { used, limit: GUEST_LIMITS.image } },
          }),
          {
            status: 429,
            headers: { 'Content-Type': 'application/json', ...corsHeaders },
          }
        );
      }
    }

    const admissionPolicy = resolveImageJobAdmissionPolicy(tierResolution.tier, !user);
    const qaBudgetResponse = await claimGuestQaPaidCall({
      adminClient,
      capability: 'image_job',
      quotaSubject: user ? null : guestCheck.fingerprint,
      requestKey: clientRequestId,
    });
    if (qaBudgetResponse) return qaBudgetResponse;

    const { data: admissionData, error: admissionError } = await adminClient.rpc('admit_ai_job', {
      p_job_id: crypto.randomUUID(),
      p_user_id: user?.id ?? null,
      p_guest_fingerprint: user ? null : guestCheck.fingerprint,
      p_dream_id: dreamId,
      p_job_type: 'generate_image',
      p_request_payload: {
        prompt: prompt || null,
        transcript: transcript || null,
        previousImageUrl: previousImageUrl || null,
        // Preserve legacy 1K request hashes when older clients retry a job.
        ...(imageSize !== '1K' ? { imageSize } : {}),
      },
      p_client_request_id: clientRequestId,
      p_max_attempts: admissionPolicy.maxAttempts,
      p_max_active_per_actor: admissionPolicy.maxActive,
      p_window_seconds: admissionPolicy.windowSeconds,
      p_max_created_in_window: admissionPolicy.maxPerWindow,
      p_max_global_active: admissionPolicy.maxGlobalActive,
    });

    if (admissionError) {
      console.error('[api] /image-jobs admission failed', {
        code: admissionError?.code ?? null,
      });
      return serviceUnavailable();
    }

    const admission = (admissionData ?? {}) as ImageJobAdmission;
    if (!admission.allowed) {
      return imageAdmissionBlockedResponse(admission);
    }

    const admittedJob = admission.job;
    if (!admittedJob?.id || !admittedJob.client_request_id || !admittedJob.status) {
      console.error('[api] /image-jobs admission returned invalid job payload');
      return serviceUnavailable();
    }

    if (shouldTriggerImageJobWorker(admission, admittedJob)) {
      await triggerWorkerAndLog(
        {
          supabaseUrl,
          serviceRoleKey: supabaseServiceRoleKey,
          jobId: admittedJob.id,
        },
        triggerWorker
      );
    }

    return new Response(
      JSON.stringify({
        jobId: admittedJob.id,
        status: admittedJob.status,
        clientRequestId: admittedJob.client_request_id,
        ...(admission.duplicate === true ? { duplicate: true } : {}),
        ...(admission.requeued === true ? { requeued: true } : {}),
      }),
      {
        status: 202,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      }
    );
  } catch {
    console.error('[api] /image-jobs request failed');
    return new Response(JSON.stringify({ error: 'Invalid request' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  }
}

export async function handleGetImageJobStatus(ctx: ApiContext): Promise<Response> {
  const { req, user, supabaseUrl, supabaseServiceRoleKey } = ctx;

  if (!supabaseServiceRoleKey) {
    return serviceUnavailable();
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { jobId?: string };
    const guestCheck = await requireGuestSession(req, null, user);
    if (guestCheck instanceof Response) {
      return guestCheck;
    }

    const jobIdInput = validateBoundedText(body?.jobId, {
      field: 'jobId',
      maxChars: AI_REQUEST_LIMITS.clientRequestIdChars,
    });
    if (!jobIdInput.ok) return aiInputErrorResponse(jobIdInput);
    const jobId = jobIdInput.value;
    if (!isValidClientRequestId(jobId)) {
      return aiInputErrorResponse({
        ok: false,
        code: 'INVALID_INPUT',
        field: 'jobId',
      });
    }

    const adminClient = createAdminClient(supabaseUrl, supabaseServiceRoleKey);
    const actor = {
      userId: user?.id ?? null,
      guestFingerprint: guestCheck.fingerprint,
    };

    const { data: job } = await buildImageJobActorFilter(
      adminClient.from('ai_jobs').select('*').eq('id', jobId).limit(1),
      actor
    ).maybeSingle();

    const normalizedJob = (job ?? null) as ImageJobRow | null;

    if (!normalizedJob) {
      return new Response(JSON.stringify({ error: 'Job not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    if (normalizedJob.status === 'queued') {
      await triggerWorkerAndLog({
        supabaseUrl,
        serviceRoleKey: supabaseServiceRoleKey,
        jobId: normalizedJob.id,
      });
    }

    return new Response(JSON.stringify(mapImageJobStatusResponse(normalizedJob)), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  } catch {
    console.error('[api] /image-jobs/status request failed');
    return new Response(JSON.stringify({ error: 'Invalid request' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  }
}
