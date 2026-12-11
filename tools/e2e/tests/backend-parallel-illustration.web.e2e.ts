import { randomUUID } from 'node:crypto';
import { admin, expect, journal, test } from '../backend-guest-fixtures';
import { login } from '../backend-fixtures';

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
  await page.getByTestId('btn.dream.primaryCta').click();
  await page.getByTestId('modal.aiConsent').getByTestId('btn.aiConsent.accept').click();

  const readDream = async () => {
    const { data, error } = await admin().from('dreams').select('analysis_status,image_url').eq('id', inserted.data.id).single();
    if (error) throw error;
    return data;
  };
  await expect.poll(async () => (await readDream()).image_url, { timeout: 45_000 }).toContain('/dream-images/');
  const { data: jobs, error } = await admin().from('ai_jobs')
    .select('job_type, status, client_request_id, attempt_count, request_payload, result_payload')
    .eq('dream_id', inserted.data.id).order('job_type');
  if (error) throw error;
  expect(jobs).toHaveLength(2);
  expect(jobs[0]).toMatchObject({ job_type: 'analyze_dream', status: 'succeeded', attempt_count: 1 });
  expect(jobs[1]).toMatchObject({
    job_type: 'generate_image', client_request_id: jobs[0].client_request_id, status: 'succeeded', attempt_count: 1,
    request_payload: { analysisTranscriptSha256: jobs[0].request_payload.transcript_sha256 },
    result_payload: { imageUrl: (await readDream()).image_url },
  });
  const image = page.getByTestId('btn.journal.illustration.expand').or(page.getByTestId('btn.dreamDetail.savedMoment.open'))
    .filter({ visible: true }).first();
  await expect(image).toBeVisible({ timeout: 30_000 });
  await image.click();
  const view = page.getByRole('dialog').filter({ visible: true });
  await expect(view).toBeVisible();
  await app.screenshot('chat-et-licorne');
});
