import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { corsHeaders } from '../api/lib/constants.ts';
import { AI_REQUEST_LIMITS, isValidUuid } from '../api/lib/aiRequestPolicy.ts';
import { hashAnalysisTranscript, hashJournalAnalysisTranscript } from '../api/lib/analysisTranscriptHash.ts';
import { resolveStoredTranscriptForAi } from '../api/lib/prompts.ts';
import { takePreparedReading, transcriptSha256 } from '../api/lib/analysisPreview.ts';
import { attachPreparedIllustration, type AttachedPainting } from '../api/services/previewIllustration.ts';
import {
  ANALYSIS_JOB_WORKER_AUTH_HEADER,
  createAnalysisAdminClient,
  triggerAnalysisWorker,
  type AnalysisJobRow,
} from '../api/services/analysisJobs.ts';
import { analysisCredentials, keepStoredDreamClass, loadKnownDreamSymbols, runDreamAnalysis } from '../api/services/dreamAnalysis.ts';
import { classifyTextError, textAnalysisFailureCode } from '../api/services/claude.ts';
import { ProviderCircuitOpenError } from '../api/lib/providerCircuit.ts';
import { isTerminalTextAnalysisFailure } from '../api/lib/textAnalysisRefund.ts';
import {
  parallelDreamIllustrationsEnabled,
  resolveImageJobAdmissionPolicy,
  triggerImageJobWorker,
} from '../api/services/imageJobs.ts';
import { createStorageHelpers } from '../api/services/storage.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders },
  });

const getRequiredEnv = (name: string): string => {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error(`Missing ${name}`);
  return value;
};

const isAuthorized = (req: Request, serviceRoleKey: string): boolean => {
  const apikey = req.headers.get('apikey')?.trim();
  const workerSecret = req.headers.get(ANALYSIS_JOB_WORKER_AUTH_HEADER)?.trim();
  return apikey === serviceRoleKey || workerSecret === serviceRoleKey;
};

export const claimSpecificJob = async (
  adminClient: ReturnType<typeof createAnalysisAdminClient>,
  jobId: string,
  now = Date.now()
): Promise<AnalysisJobRow | null> => {
  const { data: current, error: currentError } = await adminClient
    .from('ai_jobs')
    .select('*')
    .eq('id', jobId)
    .eq('job_type', 'analyze_dream')
    .limit(1)
    .maybeSingle();
  if (currentError) throw currentError;

  const job = (current ?? null) as AnalysisJobRow | null;
  if (!job || job.status !== 'queued' || job.attempt_count >= job.max_attempts
    || Date.parse(job.request_payload?.retry_not_before ?? '') > now) {
    return null;
  }

  const { data: claimed, error: claimError } = await adminClient
    .from('ai_jobs')
    .update({
      status: 'running',
      started_at: new Date().toISOString(),
      finished_at: null,
      error_code: null,
      error_message: null,
      attempt_count: job.attempt_count + 1,
    })
    .eq('id', job.id)
    .eq('job_type', 'analyze_dream')
    .eq('status', 'queued')
    .eq('attempt_count', job.attempt_count)
    .select('*')
    .limit(1)
    .maybeSingle();
  if (claimError) throw claimError;
  return (claimed ?? null) as AnalysisJobRow | null;
};

const updateJob = async (
  adminClient: ReturnType<typeof createAnalysisAdminClient>,
  jobId: string,
  values: Partial<AnalysisJobRow>
) => {
  const { error } = await adminClient.from('ai_jobs').update(values).eq('id', jobId).eq('status', 'running');
  if (error) throw error;
};

const markDreamAnalysisFailed = async (
  adminClient: ReturnType<typeof createAnalysisAdminClient>,
  job: AnalysisJobRow
) => {
  const { error } = await adminClient
    .from('dreams')
    .update({
      analysis_status: 'failed',
      revision_id: crypto.randomUUID(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', job.dream_id)
    .eq('user_id', job.user_id)
    .eq('analysis_request_id', job.client_request_id)
    .eq('analysis_status', 'pending');
  if (error) {
    console.warn('[analysis-job-worker] Failed to persist terminal dream state', {
      jobId: job.id,
      code: error?.code ?? null,
    });
  }
};

export const failJob = async (
  adminClient: ReturnType<typeof createAnalysisAdminClient>,
  job: AnalysisJobRow,
  errorCode: string,
  errorMessage: string
) => {
  await updateJob(adminClient, job.id, {
    status: 'failed',
    error_code: errorCode,
    error_message: errorMessage,
    finished_at: new Date().toISOString(),
  });
  await markDreamAnalysisFailed(adminClient, job);
};

export const requeueJob = async (
  adminClient: ReturnType<typeof createAnalysisAdminClient>,
  job: AnalysisJobRow,
  errorCode: string,
  errorMessage: string,
  retryAt?: number,
  providerDeferred = false
) => {
  await updateJob(adminClient, job.id, {
    status: 'queued',
    ...(providerDeferred ? { attempt_count: Math.max(0, job.attempt_count - 1) } : {}),
    ...(retryAt === undefined ? {} : { request_payload: { ...job.request_payload, retry_not_before: new Date(retryAt).toISOString() } }),
    error_code: errorCode,
    error_message: errorMessage,
    finished_at: null,
  });
};

export const serializeAnalysisJobError = (error: unknown) => {
  const classified = classifyTextError(error);
  const errorCode = textAnalysisFailureCode(error);
  // Retrying a service attempt is safe: every mutation is guarded on status=running.
  // Refund authority remains the independent SQL allowlist at terminal failure.
  const retryable = !isTerminalTextAnalysisFailure(errorCode);
  return {
    errorCode,
    errorMessage: classified.userMessage,
    retryable,
    retryAfterMs: Math.min(30_000, Math.max(0, (classified.retryAfter ?? 0) * 1000)),
  };
};

export const hasAuthorizedAnalysisTranscript = async (
  job: AnalysisJobRow,
  transcript: unknown
): Promise<boolean> => {
  const expectedHash = job.request_payload?.transcript_sha256;
  return typeof transcript === 'string'
    && typeof expectedHash === 'string'
    && /^[0-9a-f]{64}$/.test(expectedHash)
    && (await hashAnalysisTranscript(transcript)) === expectedHash;
};

/** Equal budgets, bounded exponential delay with 0.8–1.3 jitter. Attempts remain 3. */
export const analysisRetryDelayMs = (attempt: number, random = Math.random()): number =>
  Math.min(30_000, 1_000 * 2 ** Math.max(0, attempt - 1) * (0.8 + random * 0.5));

type RetryTiming = { now: () => number; random: () => number; sleep: (ms: number) => Promise<void> };
const retryTiming: RetryTiming = {
  now: Date.now, random: Math.random, sleep: (ms) => new Promise(resolve => setTimeout(resolve, ms)),
};

export const processAnalysisJob = async (input: {
  supabaseUrl: string;
  serviceRoleKey: string;
  storageBucket: string;
  jobId: string;
}, timing: RetryTiming = retryTiming) => {
  const adminClient = createAnalysisAdminClient(input.supabaseUrl, input.serviceRoleKey);
  let job: AnalysisJobRow | null = null;
  let attachedPainting: AttachedPainting | null = null;
  let discardUnpublishedIllustration = false;
  const failCurrentJob = async (failed: AnalysisJobRow, code: string, message: string) => {
    await failJob(adminClient, failed, code, message);
    discardUnpublishedIllustration = failed.request_payload?.replaceExistingImage === true;
  };
  // An analysis not saved: the painting attached for it leaves the dream only if the dream's
  // text is no longer the one it was painted from. Asked again for the same text, it stays.
  const dropStalePainting = async () => {
    if (!attachedPainting || !job) return;
    try {
      // A completion that committed with its answer lost keeps its illustration.
      const { data: current, error: currentError } = await adminClient.from('ai_jobs').select('status')
        .eq('id', job.id).maybeSingle();
      if (currentError || (current as any)?.status === 'succeeded') return;
      const { data, error } = await adminClient.from('dreams').select('transcript')
        .eq('id', job.dream_id).eq('user_id', job.user_id).maybeSingle();
      if (error || (data && await hasAuthorizedAnalysisTranscript(job, (data as any).transcript))) return;
      await attachedPainting.detach();
    } catch {
      console.warn('[analysis-job-worker] could not check a prepared painting', { jobId: job.id });
    }
  };

  try {
    job = await claimSpecificJob(adminClient, input.jobId, timing.now());
    if (!job || job.status !== 'running') return;

    const { data: dream, error: dreamError } = await adminClient
      .from('dreams')
      .select('id,user_id,title,transcript,analysis_status,analysis_request_id,is_analyzed,theme,precise_theme,dream_type,image_url')
      .eq('id', job.dream_id)
      .eq('user_id', job.user_id)
      .limit(1)
      .maybeSingle();

    if (dreamError) throw dreamError;
    if (!dream) {
      await failCurrentJob(job, 'DREAM_NOT_FOUND', 'Dream not found');
      return;
    }
    if (String((dream as any).analysis_request_id ?? '') !== job.client_request_id) {
      await failCurrentJob(job, 'ANALYSIS_REQUEST_STALE', 'Analysis request is stale');
      return;
    }
    if ((dream as any).analysis_status !== 'pending' || (dream as any).is_analyzed === true) {
      await failCurrentJob(job, 'ANALYSIS_STATE_CONFLICT', 'Dream analysis state changed');
      return;
    }

    const transcript = (dream as any).transcript;
    if (!(await hasAuthorizedAnalysisTranscript(job, transcript))) {
      await failCurrentJob(job, 'ANALYSIS_TRANSCRIPT_CHANGED', 'Dream transcript changed');
      return;
    }

    const resolvedTranscript = resolveStoredTranscriptForAi(
      transcript,
      AI_REQUEST_LIMITS.transcriptRequestChars
    );
    if (!resolvedTranscript.ok) {
      await failCurrentJob(job, 'INVALID_TRANSCRIPT', 'Dream transcript is invalid');
      return;
    }

    const { data: tierData, error: tierError } = await adminClient.rpc(
      'get_effective_subscription_tier',
      { p_user_id: job.user_id }
    );
    if (tierError) throw tierError;
    const imageTier = tierData === 'plus' || tierData === 'premium' ? 'plus' : 'free';
    const lang = String(job.request_payload?.lang ?? 'en');
    // A reading prepared while the account's analyses were used up is this analysis: the
    // model is not asked twice for the same dream, text and language.
    const prepared = await takePreparedReading(adminClient, {
      userId: job.user_id,
      dreamId: job.dream_id,
      lang,
      transcriptSha256: await transcriptSha256(resolvedTranscript.storedTranscript),
    });
    const imagePolicy = resolveImageJobAdmissionPolicy(imageTier, false);
    const illustrationFromTranscript = !prepared && job.request_payload?.replaceExistingImage === true
      && !String((dream as any).image_url ?? '').trim() && parallelDreamIllustrationsEnabled();
    const earlyIllustration = illustrationFromTranscript
      ? Promise.resolve(adminClient.rpc('admit_parallel_dream_illustration', {
          p_analysis_job_id: job.id,
          p_image_job_id: crypto.randomUUID(),
          p_image_max_attempts: imagePolicy.maxAttempts,
          p_image_max_active_per_actor: imagePolicy.maxActive,
          p_image_window_seconds: imagePolicy.windowSeconds,
          p_image_max_created_in_window: imagePolicy.maxPerWindow,
          p_max_global_active: imagePolicy.maxGlobalActive,
        })).then(({ data, error }) => {
          if (error) {
            console.warn('[analysis-job-worker] Early illustration admission unavailable', { code: error.code });
            return;
          }
          const image = (data as { job?: { id: string; status: string } } | null)?.job;
          // The analysis owns admission, and the existing image worker owns rendering and retries.
          if (image?.status === 'queued') {
            const dispatch = triggerImageJobWorker({ ...input, jobId: image.id });
            if (!runInBackground(dispatch)) void dispatch;
          }
        }).catch(() => console.warn('[analysis-job-worker] Early illustration admission unavailable'))
      : undefined;
    const reading = prepared ?? await runDreamAnalysis({
      ...analysisCredentials(job.request_payload?.aiConsentVersion),
      transcript: resolvedTranscript.promptTranscript,
      truncatedForPrompt: resolvedTranscript.truncatedForPrompt,
      lang,
      knownSymbols: await loadKnownDreamSymbols(adminClient, job.user_id, job.dream_id, '/analysis-job-worker'),
      route: '/analysis-job-worker',
      illustrationFromTranscript,
    });
    // Settle admission, not rendering, before the completion RPC looks up the illustration.
    await earlyIllustration;
    const analysis = keepStoredDreamClass(dream as Record<string, unknown>, reading);
    // Opened with no illustration asked, the dream gets the painting its preview already paid
    // for before its analysis shows as done, so the app reads both at once. A painting still
    // under way is left to the image job that "Illustrer" asks for, which waits for it.
    attachedPainting = prepared && job.request_payload?.replaceExistingImage !== true
      ? await attachPreparedIllustration(adminClient, {
        bucket: input.storageBucket, userId: job.user_id, dreamId: job.dream_id, prompt: prepared.imagePrompt.trim(),
        analysisRequestId: job.client_request_id, waitMs: 0,
      })
      : null;

    const { data: completionData, error: completionError } = await adminClient.rpc(
      'complete_authenticated_analysis_job',
      {
        p_job_id: job.id,
        p_analysis_result: {
          ...analysis,
          illustrationFromTranscript,
          analysisTranscriptHash: hashJournalAnalysisTranscript(resolvedTranscript.storedTranscript),
        },
        p_image_job_id: crypto.randomUUID(),
        p_image_max_attempts: imagePolicy.maxAttempts,
        p_image_max_active_per_actor: imagePolicy.maxActive,
        p_image_window_seconds: imagePolicy.windowSeconds,
        p_image_max_created_in_window: imagePolicy.maxPerWindow,
        p_max_global_active: imagePolicy.maxGlobalActive,
      }
    );
    if (completionError) throw completionError;

    const completion = (completionData ?? {}) as Record<string, any>;
    if (completion.completed !== true) {
      // Refused (the text edited or the analysis asked again meanwhile): the painting of a
      // former text leaves the dream.
      await dropStalePainting();
      await failCurrentJob(
        job,
        String(completion.code ?? 'ANALYSIS_COMPLETION_FAILED'),
        'Analysis completion failed'
      );
      return;
    }

    discardUnpublishedIllustration = completion.discard_unpublished_image === true;
    const imageJobId = typeof completion.image_job?.id === 'string'
      ? completion.image_job.id
      : null;
    if (imageJobId && completion.image_job?.status === 'queued') {
      await triggerImageJobWorker({
        supabaseUrl: input.supabaseUrl,
        serviceRoleKey: input.serviceRoleKey,
        jobId: imageJobId,
      });
    }
  } catch (error) {
    console.warn('[analysis-job-worker] Job attempt failed', {
      jobId: input.jobId,
      attempt: job?.attempt_count ?? null,
    });
    if (!job || job.status !== 'running') return;

    const serialized = serializeAnalysisJobError(error);
    const providerDeferred = error instanceof ProviderCircuitOpenError;
    if (serialized.retryable && (providerDeferred || job.attempt_count < job.max_attempts)) {
      const delay = Math.max(analysisRetryDelayMs(job.attempt_count, timing.random()), serialized.retryAfterMs);
      await requeueJob(adminClient, job, serialized.errorCode, serialized.errorMessage, timing.now() + delay, providerDeferred);
      // Persist the deadline first: polling/scheduler invocations must not bypass backoff.
      await timing.sleep(delay);
      try {
        await triggerAnalysisWorker({
          supabaseUrl: input.supabaseUrl,
          serviceRoleKey: input.serviceRoleKey,
          jobId: job.id,
        });
      } catch {
        // The durable queued row remains recoverable through status polling or
        // a later scheduler invocation; never turn trigger failure into a
        // terminal analysis failure.
        console.warn('[analysis-job-worker] Retry trigger failed', { jobId: job.id });
      }
      return;
    }
    await dropStalePainting();
    await failCurrentJob(job, serialized.errorCode, serialized.errorMessage);
  } finally {
    if (job && discardUnpublishedIllustration) {
      try {
        const { data: url, error } = await adminClient.rpc('discard_unpublished_dream_illustration', {
          p_analysis_job_id: job.id,
        });
        if (error) throw error;
        if (typeof url === 'string') {
          await createStorageHelpers({
            supabaseUrl: input.supabaseUrl, supabaseServiceRoleKey: input.serviceRoleKey,
            storageBucket: input.storageBucket, ownerId: job.user_id,
          }).deleteImageFromStorage(url);
        }
      } catch {
        console.warn('[analysis-job-worker] Could not discard unpublished illustration', { jobId: job.id });
      }
    }
  }
};

const runInBackground = (task: Promise<unknown>): boolean => {
  const edgeRuntime = (globalThis as {
    EdgeRuntime?: { waitUntil?: (promise: Promise<unknown>) => void };
  }).EdgeRuntime;
  if (typeof edgeRuntime?.waitUntil !== 'function') return false;
  edgeRuntime.waitUntil(task);
  return true;
};

export const handleAnalysisJobWorkerRequest = async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const supabaseUrl = getRequiredEnv('SUPABASE_URL');
    const serviceRoleKey = getRequiredEnv('SUPABASE_SERVICE_ROLE_KEY');
    if (!isAuthorized(req, serviceRoleKey)) return json({ error: 'Unauthorized' }, 401);

    const body = (await req.json().catch(() => ({}))) as { jobId?: unknown };
    const jobId = typeof body.jobId === 'string' ? body.jobId.trim() : '';
    if (!isValidUuid(jobId)) return json({ error: 'Invalid jobId' }, 400);

    const storageBucket = Deno.env.get('SUPABASE_STORAGE_BUCKET')?.trim() || 'dream-images';
    const task = processAnalysisJob({ supabaseUrl, serviceRoleKey, storageBucket, jobId });
    if (runInBackground(task)) {
      return json({ ok: true, jobId, status: 'accepted' }, 202);
    }
    await task;
    return json({ ok: true, jobId, status: 'processed' });
  } catch {
    console.error('[analysis-job-worker] Unhandled worker request error');
    return json({ error: 'Internal server error' }, 500);
  }
};

const shouldListenForWorkerRequests = (): boolean =>
  import.meta.main
  || typeof (globalThis as { EdgeRuntime?: unknown }).EdgeRuntime !== 'undefined';

if (shouldListenForWorkerRequests()) {
  serve(handleAnalysisJobWorkerRequest);
}
