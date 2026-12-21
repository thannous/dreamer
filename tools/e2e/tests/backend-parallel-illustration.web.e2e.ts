import { randomUUID } from 'node:crypto';
import { admin, expect, journal, test } from '../backend-guest-fixtures';
import { login } from '../backend-fixtures';
import type { Response } from 'playwright/test';

const transcript = 'J’ai rêvé que j’étais avec mon chat et on était sur une licorne, enlacés.';

test('a first Dreamer reading publishes its parallel illustration', async ({ app, page, accounts, guestApi }) => {
  // Install the local API routes before the browser makes requests.
  void guestApi;
  const account = accounts.free;
  const inserted = await admin().from('dreams').insert({
    user_id: account.id, title: 'Le chat et la licorne', transcript, interpretation: '',
    shareable_quote: '', dream_type: 'Everyday Dream', theme: 'calm',
    client_request_id: randomUUID(), analysis_status: 'none', is_analyzed: false,
  }).select('id').single();
  if (inserted.error) throw inserted.error;
  await login(page, account);
  await journal(page);
  await page.getByTestId(/^dream\.item\./).filter({ hasText: transcript }).click();
  const statusResponse = page.waitForResponse(async (response) => {
    return isWorkflowStatus(response) && (await response.json()).status === 'succeeded';
  });
  await page.getByTestId('component.dreamDetail.savedMoment').scrollIntoViewIfNeeded();
  await page.getByTestId('btn.dream.primaryCta').click();
  await page.getByTestId('modal.aiConsent').getByTestId('btn.aiConsent.accept').click();

  const readDream = async () => {
    const { data, error } = await admin().from('dreams').select('analysis_status,image_url,analysis_details').eq('id', inserted.data.id).single();
    if (error) throw error;
    return data;
  };
  await expect.poll(async () => (await readDream()).image_url, { timeout: 45_000 }).toContain('/dream-images/');
  expect((await readDream()).analysis_details.promptVersion).toBe('analysis-2026-12-19.direct-illustration4');
  expect((await readDream()).analysis_details.illustrationJobId).toBeUndefined();
  const { data: jobs, error } = await admin().from('ai_jobs')
    .select('job_type, status, client_request_id, attempt_count, request_payload, result_payload')
    .eq('dream_id', inserted.data.id).order('job_type');
  if (error) throw error;
  expect(jobs).toHaveLength(2);
  expect(jobs[0]).toMatchObject({
    job_type: 'analyze_dream', status: 'succeeded', attempt_count: 1,
    request_payload: { aiConsentVersion: 3 },
  });
  expect(jobs[1]).toMatchObject({
    job_type: 'generate_image', client_request_id: jobs[0].client_request_id, status: 'succeeded', attempt_count: 1,
    request_payload: { analysisTranscriptSha256: jobs[0].request_payload.transcript_sha256 },
    result_payload: { imageUrl: (await readDream()).image_url },
  });
  expect(await (await statusResponse).json()).toMatchObject({
    clientRequestId: jobs[0].client_request_id,
    status: 'succeeded',
    imageStatus: { clientRequestId: jobs[0].client_request_id },
  });
  const image = page.getByTestId('btn.journal.illustration.expand').or(page.getByTestId('btn.dreamDetail.savedMoment.open'))
    .filter({ visible: true }).first();
  await expect(image).toBeVisible({ timeout: 30_000 });
  await image.click();
  const view = page.getByRole('dialog').filter({ visible: true });
  await expect(view).toBeVisible();
  await app.screenshot('chat-et-licorne');
});

function isWorkflowStatus(response: Response) {
  return response.ok() && response.request().method() === 'POST'
    && new URL(response.url()).pathname.endsWith('/analysis-jobs/status');
}

test('reopening a reading follows its pending illustration through the common status even without Realtime', async ({
  page, accounts, guestApi,
}) => {
  void guestApi;
  const account = accounts.free;
  const analysisId = randomUUID();
  const requestId = randomUUID();
  const imageId = randomUUID();
  const inserted = await admin().from('dreams').insert({
    user_id: account.id, title: 'Une lecture déjà publiée', transcript, interpretation: 'Une lecture complète.',
    shareable_quote: '', dream_type: 'Everyday Dream', theme: 'calm',
    client_request_id: randomUUID(), analysis_request_id: requestId,
    analysis_status: 'done', is_analyzed: true, analyzed_at: new Date().toISOString(), analysis_details: { illustrationJobId: imageId },
  }).select('id').single();
  if (inserted.error) throw new Error('Could not create the completed reading: ' + inserted.error.message);
  const { error } = await admin().from('ai_jobs').insert([
    {
      id: analysisId, user_id: account.id, dream_id: inserted.data.id, job_type: 'analyze_dream',
      status: 'succeeded', client_request_id: requestId, request_payload: { replaceExistingImage: true }, attempt_count: 1,
      result_payload: { imageJob: { id: imageId, status: 'running', client_request_id: requestId } },
    },
    {
      id: imageId, user_id: account.id, dream_id: inserted.data.id, job_type: 'generate_image',
      status: 'running', client_request_id: requestId, request_payload: {}, attempt_count: 1, result_payload: null,
    },
  ]);
  if (error) throw new Error('Could not create the paired jobs: ' + error.message);

  const separateReads: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith('/image-jobs/status')) separateReads.push(request.url());
  });
  const runningStatus = page.waitForResponse(async (response) => {
    if (!isWorkflowStatus(response) || response.request().postDataJSON().clientRequestId !== requestId) return false;
    return (await response.json()).imageStatus?.status === 'running';
  });
  await login(page, account);
  await journal(page);
  expect(await (await runningStatus).json()).toMatchObject({
    status: 'succeeded',
    imageStatus: { jobId: imageId, status: 'running' },
  });
  const finalStatus = page.waitForResponse(async (response) => {
    if (!isWorkflowStatus(response) || response.request().postDataJSON().clientRequestId !== requestId) return false;
    return (await response.json()).imageStatus?.status === 'failed';
  });
  const failure = await admin().from('ai_jobs').update({
    status: 'failed', error_code: 'IMAGE_JOB_FAILED', error_message: 'Fixture image unavailable.',
  }).eq('id', imageId);
  if (failure.error) throw failure.error;
  expect(await (await finalStatus).json()).toMatchObject({
    status: 'succeeded',
    imageStatus: { jobId: imageId, status: 'failed', errorCode: 'IMAGE_JOB_FAILED' },
  });
  const dream = await admin().from('dreams')
    .select('analysis_status,analysis_details,image_generation_error_code').eq('id', inserted.data.id).single();
  if (dream.error) throw dream.error;
  expect(dream.data.analysis_status).toBe('done');
  expect(dream.data.analysis_details.illustrationJobId).toBeUndefined();
  expect(dream.data.image_generation_error_code).toBe('IMAGE_JOB_FAILED');
  expect(separateReads).toEqual([]);
});
