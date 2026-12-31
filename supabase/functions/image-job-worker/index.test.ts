import { assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import type { ImageJobRow } from '../api/services/imageJobs.ts';
import {
  dreamWasDeleted,
  IMAGE_RETRY_PAYLOAD_HASH_KEY,
  claimSpecificJob,
  formerIllustrationGoes,
  imageRetryDelayMs,
  markTerminalFailure,
  persistDreamImageFailure,
  persistDreamImageResult,
  preparedPaintingMatch,
  redactedRequestPayload,
  requeueJob,
  storedTranscriptSha256,
} from './index.ts';

type DreamUpdate = {
  table: string;
  values: Record<string, unknown>;
  filters: Record<string, unknown>;
};

const createUpdateTracker = () => {
  const updates: DreamUpdate[] = [];
  const client = {
    from(table: string) {
      let values: Record<string, unknown> = {};
      const filters: Record<string, unknown> = {};
      let recorded = false;
      const query = {
        update(next: Record<string, unknown>) {
          values = next;
          return query;
        },
        eq(column: string, value: unknown) {
          filters[column] = value;
          if (!recorded) {
            updates.push({ table, values, filters });
            recorded = true;
          }
          return query;
        },
        then(resolve: (value: { error: null }) => void) {
          resolve({ error: null });
        },
      };
      return query;
    },
  };
  return { client, updates };
};

const imageJob: ImageJobRow = {
  id: '11111111-1111-4111-8111-111111111111',
  user_id: 'user-1',
  guest_fingerprint: null,
  dream_id: 42,
  job_type: 'generate_image',
  status: 'running',
  request_payload: { prompt: 'moonlit forest' },
  result_payload: null,
  error_code: null,
  error_message: null,
  attempt_count: 3,
  max_attempts: 3,
  client_request_id: '3f73ab45-9a14-4db9-94a3-d24724457d9e',
  quota_claimed: false,
  quota_claimed_at: null,
  created_at: '2026-08-29T00:00:00.000Z',
  started_at: '2026-08-29T00:00:01.000Z',
  finished_at: null,
};

Deno.test('terminal image failure flags only image_generation_failed on the dream', async () => {
  const { client, updates } = createUpdateTracker();

  await markTerminalFailure(
    client as any,
    imageJob,
    'IMAGE_JOB_FAILED',
    'Image generation failed'
  );

  const jobUpdate = updates.find((update) => update.table === 'ai_jobs');
  const dreamUpdate = updates.find((update) => update.table === 'dreams');

  assertEquals(jobUpdate?.filters.id, imageJob.id);
  assertEquals(jobUpdate?.values.status, 'failed');
  assertEquals(dreamUpdate, {
    table: 'dreams',
    values: { image_generation_failed: true },
    filters: { id: 42, user_id: 'user-1' },
  });
  assertEquals('interpretation' in (dreamUpdate?.values ?? {}), false);
  assertEquals('is_analyzed' in (dreamUpdate?.values ?? {}), false);
  assertEquals('analysis_status' in (dreamUpdate?.values ?? {}), false);
  assertEquals('title' in (dreamUpdate?.values ?? {}), false);
  assertEquals('image_url' in (dreamUpdate?.values ?? {}), false);
});

Deno.test('HD refund failure still persists the terminal dream failure', async () => {
  const { client, updates } = createUpdateTracker();
  const quotaCalls: string[] = [];
  const failingQuotaClient = {
    ...client,
    rpc(name: string) {
      quotaCalls.push(name);
      return Promise.resolve({ data: null, error: new Error('quota unavailable') });
    },
  };
  await markTerminalFailure(
    failingQuotaClient as any,
    { ...imageJob, request_payload: { ...imageJob.request_payload, imageSize: '4K' } },
    'IMAGE_JOB_FAILED',
    'Image generation failed'
  );
  assertEquals(quotaCalls, ['finish_hd_image_credit']);
  assertEquals(updates.find((update) => update.table === 'ai_jobs')?.values.status, 'failed');
  assertEquals(updates.find((update) => update.table === 'dreams')?.values.image_generation_failed, true);
});

Deno.test('image success clears image_generation_failed without touching text analysis', async () => {
  const { client, updates } = createUpdateTracker();

  await persistDreamImageResult(
    client as any,
    imageJob,
    'https://example.test/dream.webp'
  );

  assertEquals(updates, [
    {
      table: 'dreams',
      values: {
        image_url: 'https://example.test/dream.webp',
        image_generation_failed: false,
      },
      filters: { id: 42, user_id: 'user-1' },
    },
  ]);
  assertEquals('interpretation' in updates[0].values, false);
  assertEquals('is_analyzed' in updates[0].values, false);
  assertEquals('analysis_status' in updates[0].values, false);
});

Deno.test('image failure persistence does not write analysis columns', async () => {
  const { client, updates } = createUpdateTracker();

  await persistDreamImageFailure(client as any, imageJob);

  assertEquals(Object.keys(updates[0].values), ['image_generation_failed']);
  assertEquals(updates[0].values.image_generation_failed, true);
});

Deno.test('redacted image payload preserves the retry fingerprint and drops user text', () => {
  const hashedJob: ImageJobRow = {
    ...imageJob,
    request_payload: {
      prompt: 'moonlit forest',
      transcript: 'I walked through a moonlit forest',
      previousImageUrl: 'https://example.test/previous.webp',
      _retryPayloadHash: 'd41d8cd98f00b204e9800998ecf8427e',
    } as ImageJobRow['request_payload'],
  };

  const redacted = redactedRequestPayload(hashedJob);

  assertEquals(redacted, {
    redacted: true,
    hadPrompt: true,
    hadTranscript: true,
    hadPreviousImage: true,
    [IMAGE_RETRY_PAYLOAD_HASH_KEY]: 'd41d8cd98f00b204e9800998ecf8427e',
  });
  assertEquals('prompt' in redacted, false);
  assertEquals('transcript' in redacted, false);
  assertEquals('previousImageUrl' in redacted, false);
  assertEquals(JSON.stringify(redacted).includes('moonlit forest'), false);
  assertEquals(JSON.stringify(redacted).includes('I walked through'), false);
});

Deno.test('legacy redacted image payload keeps presence flags without inventing a fingerprint', () => {
  const redacted = redactedRequestPayload(imageJob);

  assertEquals(redacted, {
    redacted: true,
    hadPrompt: true,
    hadTranscript: false,
    hadPreviousImage: false,
  });
  assertEquals(IMAGE_RETRY_PAYLOAD_HASH_KEY in redacted, false);
});

Deno.test('terminal image failure persists the redacted fingerprint without user text', async () => {
  const { client, updates } = createUpdateTracker();
  const hashedJob: ImageJobRow = {
    ...imageJob,
    request_payload: {
      prompt: 'secret prompt text',
      _retryPayloadHash: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    } as ImageJobRow['request_payload'],
  };

  await markTerminalFailure(client as any, hashedJob, 'IMAGE_JOB_FAILED', 'Image generation failed');

  const jobUpdate = updates.find((update) => update.table === 'ai_jobs');
  const storedPayload = jobUpdate?.values.request_payload as Record<string, unknown>;
  assertEquals(storedPayload, {
    redacted: true,
    hadPrompt: true,
    hadTranscript: false,
    hadPreviousImage: false,
    [IMAGE_RETRY_PAYLOAD_HASH_KEY]: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  });
  assertEquals(JSON.stringify(storedPayload).includes('secret prompt text'), false);
});

Deno.test('guest image persistence keeps dream_id without inventing a user_id filter', async () => {
  const { client, updates } = createUpdateTracker();
  const guestJob: ImageJobRow = {
    ...imageJob,
    user_id: null,
    guest_fingerprint: 'guest-fingerprint',
  };

  await persistDreamImageResult(
    client as any,
    guestJob,
    'https://example.test/guest.webp'
  );
  await persistDreamImageFailure(client as any, guestJob);

  assertEquals(updates.map((update) => update.filters), [
    { id: 42 },
    { id: 42 },
  ]);
  assertEquals('user_id' in updates[0].filters, false);
  assertEquals('user_id' in updates[1].filters, false);
});

Deno.test('guest image persistence without dream_id does not write dreams', async () => {
  const { client, updates } = createUpdateTracker();
  const guestJob: ImageJobRow = {
    ...imageJob,
    user_id: null,
    guest_fingerprint: 'guest-fingerprint',
    dream_id: null,
  };

  await persistDreamImageResult(
    client as any,
    guestJob,
    'https://example.test/guest.webp'
  );
  await persistDreamImageFailure(client as any, guestJob);

  assertEquals(updates, []);
});

Deno.test('duplicate worker triggers cannot claim an already-running job', async () => {
  const client = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ limit: () => ({ maybeSingle: async () => ({ data: imageJob, error: null }) }) }) }) }) }) };
  assertEquals(await claimSpecificJob(client as any, imageJob.id), null);
});

Deno.test('an image job looks for its dream’s prepared painting by prompt, or by text for a first illustration only', () => {
  const job = { user_id: 'u1', dream_id: 7 };
  assertEquals(preparedPaintingMatch(job, { prompt: 'A river of glass', imageSize: '1K' }), 'prompt');
  assertEquals(preparedPaintingMatch(job, { prompt: '', imageSize: '1K' }), 'transcript');
  // A dream painted again asks for a new painting, not the prepared one.
  assertEquals(preparedPaintingMatch(job, { prompt: '', previousImageUrl: 'https://example.test/own.jpg', imageSize: '1K' }), null);
  assertEquals(preparedPaintingMatch(job, { prompt: 'A river of glass', imageSize: '2K' }), null);
  assertEquals(preparedPaintingMatch({ user_id: null, dream_id: 7 }, { prompt: '', imageSize: '1K' }), null);
  assertEquals(preparedPaintingMatch({ user_id: 'u1', dream_id: null }, { prompt: 'p', imageSize: '1K' }), null);
});

Deno.test('a prepared painting replaces the former illustration, never itself', () => {
  assertEquals(formerIllustrationGoes('https://example.test/storage/v1/object/sign/dream-images/u1/6-old.jpg?token=t', 'u1/7-a.jpg'), true);
  assertEquals(formerIllustrationGoes('https://example.test/storage/v1/object/sign/dream-images/u1/7-a.jpg?token=t', 'u1/7-a.jpg'), false);
  assertEquals(formerIllustrationGoes(null, 'u1/7-a.jpg'), false);
});

Deno.test('a dream whose text cannot be read makes the job try again rather than paint another', async () => {
  const dreams = (answer: unknown) => {
    const builder = { select: () => builder, eq: () => builder, maybeSingle: async () => answer };
    return { from: () => builder } as unknown as Parameters<typeof storedTranscriptSha256>[0];
  };
  assertEquals((await storedTranscriptSha256(dreams({ data: { transcript: 'Je marchais.' }, error: null }), 'u1', 7))?.length, 64);
  assertEquals(await storedTranscriptSha256(dreams({ data: null, error: null }), 'u1', 7), undefined);
  const failed = await assertRejects(() => storedTranscriptSha256(dreams({ data: null, error: { message: 'down' } }), 'u1', 7));
  assertEquals((failed as { isTransient?: unknown }).isTransient, true);
});

Deno.test('a requeued image job waits, then calls the worker again for itself', async () => {
  const { client, updates } = createUpdateTracker();
  const order: string[] = [];
  const triggered: Record<string, unknown>[] = [];

  await requeueJob(
    client as any,
    { ...imageJob, status: 'running', attempt_count: 2 },
    'IMAGE_TRANSIENT',
    'Try again',
    { supabaseUrl: 'https://example.test', serviceRoleKey: 'service-role-key' },
    {
      random: () => 0.4,
      sleep: async (ms) => { order.push(`sleep ${ms}`); },
      triggerWorker: async (options) => { order.push('trigger'); triggered.push(options); return true; },
    }
  );

  assertEquals(updates.map((update) => update.values.status), ['queued']);
  // Second attempt: 2 s, with the middle of the 0.8–1.3 jitter.
  assertEquals(order, ['sleep 2000', 'trigger']);
  assertEquals(triggered, [{ supabaseUrl: 'https://example.test', serviceRoleKey: 'service-role-key', jobId: imageJob.id }]);
});

Deno.test('the image retry delay grows with the attempt and stays bounded', () => {
  assertEquals(imageRetryDelayMs(1, 0.4), 1000);
  assertEquals(imageRetryDelayMs(3, 0.4), 4000);
  assertEquals(imageRetryDelayMs(12, 1), 30_000);
});

Deno.test('a dream is deleted only when a successful read finds none', async () => {
  const reading = (answer: unknown) => {
    const query = { select: () => query, eq: () => query, maybeSingle: async () => {
      if (answer instanceof Error) throw answer;
      return answer;
    } };
    return { from: () => query } as any;
  };
  const job = { dream_id: 42, user_id: 'user-1' };
  assertEquals(await dreamWasDeleted(reading({ data: null, error: null }), job), true);
  assertEquals(await dreamWasDeleted(reading({ data: { id: 42 }, error: null }), job), false);
  assertEquals(await dreamWasDeleted(reading({ data: null, error: { code: '57014' } }), job), false);
  assertEquals(await dreamWasDeleted(reading(new Error('down')), job), false);
  assertEquals(await dreamWasDeleted(reading({ data: null, error: null }), { ...job, dream_id: null }), false);
  assertEquals(await dreamWasDeleted(reading({ data: null, error: null }), { ...job, user_id: null }), false);
});
